# KTU Engineering Graphics (Module 3) — Gemini API & 2D Drafting Integration Guide

This document provides the complete **System Instruction**, **Structured JSON Schema**, **Frontend State-Binding Logic**, and **2D Drafting Sheet Fixes** to make your Custom Question parser and 2D/3D CAD engine accurately solve KTU Module 3 problems (*Sections of Solids* & *Development of Surfaces*).

---

## 1. Root Causes Identified in Testing

1. **Parser-to-UI State Sync Gap:** Extracted constraints (such as `base edges ⊥ VP`, `equally inclined at 45°`, or `12 mm in front of the axis`) were displayed in the summary box but not committed to `CUT SOLID SETTINGS`, leaving `Base Rotation in HP` locked at `0°` and `AVP` cuts passing through the center (`d = 0`).
2. **Missing `AVP (⊥ HP)` Offset Parameter:** When `AVP` mode is active, the vertical cutting plane requires an **Offset from Axis ($d$)** rather than a **Cut Plane Height ($h$)**.
3. **2D SVG Drafting Sheet Conventions & Collisions:**
   - Detached True Shape polygons lacked thin perpendicular projectors from `VT` and a parallel $X_1Y_1$ reference line.
   - Static text placements caused `VT` labels, `θ` angle arcs, and long titles to collide with solid boundaries or overflow the canvas edge.
   - `AVP (⊥ HP)` mode continued dimensioning `θ` and `h` in the Front View and hatching the Top View instead of dimensioning `θ` and `d` on `HT` in the Top View and hatching the Sectional Front View.

---

## 2. Gemini API System Prompt (`systemInstruction`)

Configure your Gemini API request with `responseMimeType: "application/json"` and pass the following prompt as `systemInstruction`:

```text
You are a KTU Engineering Graphics (EST110 / GMEST103) geometric parameter parser for Module 3 (Sections of Solids & Development of Surfaces). Convert the user's problem statement into a strict JSON object matching the exact control parameters of the 3D/2D CAD engine.

### GEOMETRIC CONVERSION RULES (CRITICAL):
1. SOLID & BASE DIMENSIONS:
   - Identify solidType: "prism" | "pyramid" | "cylinder" | "cone".
   - Set baseSides: 3 (triangular), 4 (square), 5 (pentagonal), 6 (hexagonal). For cylinder/cone, set baseSides to 36.
   - If "diameter D" is given, set baseSize = D and isDiameter = true. If "base edge / side a" is given, set baseSize = a and isDiameter = false.

2. BASE ROTATION IN HP (`baseRotationDeg`, 0–360°):
   Assume at 0° the polygon has a bottom horizontal edge parallel to XY (VP) and the AIP cutting plane rises left-to-right (theta > 0). Compute the exact rotation angle needed:
   - Triangle (3 sides):
     * Edge parallel to VP: 0 (edge closer to VP: 180)
     * Edge perpendicular to VP: 270 (vertical edge on left, corner pointing right)
   - Square (4 sides):
     * Two edges parallel to VP: 0
     * All edges equally inclined (45°) to VP: 45
   - Pentagon (5 sides):
     * Edge parallel to VP: 0 (edge closer to VP: 36)
     * Edge perpendicular to VP: 270 (places vertical edge on the left so rising AIP cuts all 5 slant edges cleanly without clipping the right corner; use 90 only if explicitly specified "edge on right")
   - Hexagon (6 sides):
     * Two edges/faces parallel to VP: 0
     * Two edges/faces perpendicular to VP (corners on extreme left/right): 30
   - Cylinder / Cone: 0

3. RESTING CONDITION (`restingOn`):
   - "rests on its base on HP": "base"
   - "rests on one of its slant faces on HP": "slantFace"
   - "rests on one of its slant edges on HP": "slantEdge"
   - "suspended" / "axis inclined": "suspended"

4. SECTION PLANE (`planeType`, `cutPlaneAngle`, `cutPlaneHeight`, `cutPlaneOffset`):
   - "inclined at X° to HP" / "perpendicular to VP" / "AIP": planeType = "AIP", cutPlaneAngle = X.
   - "inclined at X° to VP" / "perpendicular to HP" / "AVP": planeType = "AVP", cutPlaneAngle = X.
   - If "bisecting the axis", set cutPlaneHeight = axisHeight / 2.
   - For AIP: set cutPlaneHeight = height above base on axis (mm), cutPlaneOffset = 0.
   - For AVP: set cutPlaneOffset = perpendicular distance from axis in mm (positive if "in front of axis", negative if "behind axis", 0 if "passing through axis"), cutPlaneHeight = axisHeight / 2.

5. TASK MODE (`taskMode`):
   - If prompt asks for "development" or "lateral surface": "development"
   - Otherwise ("true shape", "sectional top view", "sectional front view"): "section"

Return ONLY valid JSON with no markdown fences or extra commentary.
```

---

## 3. Gemini Structured Output Schema (`responseSchema`)

Pass this schema inside `generationConfig.responseSchema` to guarantee deterministic JSON keys and types:

```json
{
  "type": "OBJECT",
  "properties": {
    "solidType": {
      "type": "STRING",
      "enum": ["prism", "pyramid", "cylinder", "cone"]
    },
    "baseSides": {
      "type": "INTEGER"
    },
    "baseSize": {
      "type": "NUMBER"
    },
    "isDiameter": {
      "type": "BOOLEAN"
    },
    "axisHeight": {
      "type": "NUMBER"
    },
    "restingOn": {
      "type": "STRING",
      "enum": ["base", "slantFace", "slantEdge", "suspended"]
    },
    "baseRotationDeg": {
      "type": "NUMBER"
    },
    "planeType": {
      "type": "STRING",
      "enum": ["AIP", "AVP"]
    },
    "cutPlaneAngle": {
      "type": "NUMBER"
    },
    "cutPlaneHeight": {
      "type": "NUMBER"
    },
    "cutPlaneOffset": {
      "type": "NUMBER"
    },
    "taskMode": {
      "type": "STRING",
      "enum": ["section", "development"]
    },
    "summaryNote": {
      "type": "STRING"
    }
  },
  "required": [
    "solidType",
    "baseSides",
    "baseSize",
    "isDiameter",
    "axisHeight",
    "restingOn",
    "baseRotationDeg",
    "planeType",
    "cutPlaneAngle",
    "cutPlaneHeight",
    "cutPlaneOffset",
    "taskMode",
    "summaryNote"
  ]
}
```

---

## 4. Frontend API Request & State-Binding Handler

### A. Sanitize Headers (Prevents `ISO-8859-1` `fetch` Crash)
Browser `fetch()` throws a `TypeError` if any header value contains Unicode characters outside Latin-1 (`0x00–0xFF`). Always sanitize API keys and headers:

```javascript
function sanitizeHeader(value) {
  return String(value ?? "")
    .replace(/[^\x20-\x7E]/g, "")
    .trim();
}
```

### B. Gemini API Call & State Dispatch

```javascript
async function parseCustomQuestionWithGemini(questionText, apiKey) {
  const cleanKey = sanitizeHeader(apiKey);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(cleanKey)}`;

  const payload = {
    systemInstruction: {
      parts: [{ text: KTU_MODULE3_SYSTEM_PROMPT }]
    },
    contents: [
      {
        role: "user",
        parts: [{ text: questionText }]
      }
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: KTU_MODULE3_RESPONSE_SCHEMA
    }
  };

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error(`Gemini API Error: ${response.status}`);
  }

  const result = await response.json();
  const rawJson = result?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawJson) {
    throw new Error("Empty response from Gemini API");
  }

  const parsed = JSON.parse(rawJson);
  applyParsedStateToControls(parsed);
  return parsed;
}

function applyParsedStateToControls(data) {
  // 1. Solid & Dimensions
  setSolidType(data.solidType);
  if (data.solidType === "prism" || data.solidType === "pyramid") {
    setBaseSides(data.baseSides);
  }
  setBaseSize(Number(data.baseSize));
  setAxisHeight(Number(data.axisHeight));
  setRestingOn(data.restingOn);

  // 2. Orientation (Fixes 0-degree lock)
  setBaseRotationInHP(Number(data.baseRotationDeg) || 0);

  // 3. Cutting Plane Parameters
  setPlaneType(data.planeType);
  setCutPlaneAngle(Number(data.cutPlaneAngle) || 45);
  setCutPlaneHeight(Number(data.cutPlaneHeight) || 0);
  setCutPlaneOffset(Number(data.cutPlaneOffset) || 0);

  // 4. Switch View Mode if Development is requested
  if (data.taskMode === "development") {
    setActiveToolMode("development");
  } else {
    setActiveToolMode("section");
  }
}
```

---

## 5. Checklist for 2D Drafting Sheet & Solver Refinements

- [ ] **Dynamic `AVP (⊥ HP)` UI Control:** When `planeType === "AVP"`, replace the `Cut Plane Height (h)` slider with `Offset from Axis (d)` (`-R` to `+R` mm) and pass `d` into the vertical cutting plane equation $x \sin\theta - y \cos\theta = d$.
- [ ] **Conic Section Classifier (`Cone + AVP`):**
  - If $|d| = 0$: Label as `ISOSCELES TRIANGLE`
  - If $0 < |d| < R$: Label as `HYPERBOLA`
- [ ] **AVP 2D View Rules:** When `AVP` is active, draw `θ` and the offset circle `d` on `HT (AVP)` in the **Top View**, hatch the **Sectional Front View**, and update the sheet header to `Section of Solid — TV, Sectional FV & True Shape`.
- [ ] **True Shape Projectors & $X_1Y_1$ Line:** Render thin continuous projectors perpendicular to `VT` (for AIP) or `HT` (for AVP) to a parallel reference line $X_1Y_1$ to match KTU exam rubrics.
- [ ] **SVG Bounding-Box Text Clearance:**
  - Anchor `TRUE SHAPE · <SHAPE>` above `trueShapePolygon.minY - 14`.
  - Clamp the upper extension of `VT` below the sheet subtitle (`y >= headerBottom + 16`).
  - Auto-scale or wrap long headers such as `Lateral Surface Development — Radial-Line Method` to fit inside the SVG `viewBox` width.
- [ ] **Polygon Button Preset Fix:** Update the pentagon perpendicular button preset from `Sides ⊥ VP (36°)` to **`Sides ⊥ VP (270°)`** (vertical edge on the left) so the preset button matches KTU convention.