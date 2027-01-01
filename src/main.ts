/**
 * 3D Engineering Graphics Class (GMEST103 — 2024 Scheme)
 * Synchronized Three.js 3D Viewport + BIS SP:46 2D SVG Drafting Engine
 * Five-stage lesson flow: Explore · Watch · Draw · Try · Check
 */

import { BUDDY_CONTENT, getLiveBuddyTip } from './data/buddyCoach.ts';
import { PYQ_BANK, type PyqItem, type PyqModule } from './data/pyqBank.ts';
import curriculum from './data/lessons.json';
import { buildIsoModel, type IsoParams, type IsoShapeKind } from './math/isometric.ts';
import { buildLineModel, buildLineModelFromSolved, buildPointModel, type LineParams, type PointParams } from './math/pointsLines.ts';
import { formatDeg, formatMm } from './math/projection.ts';
import {
  analyzeCustomQuestion,
  type AnalyzedQuestionResult,
} from './parser/geminiAnalyzer.ts';
import {
  askMew,
  getMewQuickPrompts,
  type MewContext,
  type MewMessage,
} from './parser/mewChat.ts';
import { SAMPLE_QUESTIONS, type ParsedQuestion } from './math/questionParser.ts';
import { buildSectionModel, type SectionParams } from './math/sections.ts';
import { buildSolid, type SolidKind, type SolidParams } from './math/solids.ts';
import { renderIsoSvg, renderLineSvg, renderPointSvg, renderSectionSvg } from './svg/moduleRenderers.ts';
import { renderSolidSvg } from './svg/orthoRenderer.ts';
import { GraphicsViewport } from './three/scene.ts';
import './styles.css';

type LessonMode = 'point' | 'line' | 'solid' | 'section' | 'development' | 'isometric';
type Stage = 'explore' | 'watch' | 'draw' | 'try' | 'check';
type MobileTab = 'both' | '3d' | '2d' | 'controls';

interface LessonStep {
  title: string;
  reason: string;
}

interface LessonDef {
  id: string;
  module: string;
  moduleTitle: string;
  title: string;
  mode: LessonMode;
  summary: string;
  defaults: Record<string, unknown>;
  steps: LessonStep[];
  challenge: {
    prompt: string;
    check: Record<string, unknown>;
    hints: string[];
  };
  mistakes: string[];
  examTip: string;
}

const LESSONS = curriculum.lessons as LessonDef[];

const state = {
  lessonId: 'm2-solids',
  stage: 'explore' as Stage,
  mobileTab: (window.innerWidth > 720 && window.innerWidth <= 1060 ? 'both' : '3d') as MobileTab,
  // Display flags
  showGrid: true,
  showHidden: true,
  showDimensions: true,
  showProjectors: true,
  showLabels: true,
  showProfileView: false,
  showMistake: false,
  // Watch animation
  unfoldProgress: 0,
  cutLiftOffset: 0,
  // Draw walkthrough
  drawStep: 1,
  autoPlayTimer: null as number | null,
  // Try stage
  hintsRevealed: 0,
  tryStatus: '' as '' | 'pass' | 'retry',
  tryFeedback: '',
  // Custom question visualization
  customQuestionText: '',
  activeCustomQuestion: null as (ParsedQuestion | AnalyzedQuestionResult) | null,
  // Module parameters
  point: { label: 'P', x: 0, y: 24, z: 32 } as PointParams,
  line: { trueLength: 65, thetaDeg: 30, phiDeg: 40, hA: 12, dA: 15, startX: -25 } as LineParams,
  solid: {
    kind: 'pyramid',
    sides: 5,
    rectangular: false,
    baseSize: 28,
    baseWidth: 20,
    height: 56,
    baseAngleDeg: 0,
    tiltDeg: 35,
    turnDeg: 25,
    elevationZ: 0,
    distanceY: 28,
  } as SolidParams,
  section: {
    kind: 'pyramid',
    sides: 6,
    baseSize: 28,
    height: 62,
    baseAngleDeg: 0,
    cutHeight: 30,
    cutAngleDeg: 35,
    distanceY: 28,
  } as SectionParams,
  iso: {
    shape: 'prism-sphere',
    useIsoScale: true,
    size: 46,
    height: 58,
  } as IsoParams,
};

function currentLesson(): LessonDef {
  return LESSONS.find((l) => l.id === state.lessonId) ?? LESSONS[0];
}

const LESSON_ICONS: Record<string, string> = {
  'm1-points': '<circle cx="12" cy="12" r="3"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>',
  'm1-lines': '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M7.6 16.4 16.4 7.6"/>',
  'm2-solids': '<path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3z"/><path d="M12 12 20 7.5M12 12v9M12 12 4 7.5"/>',
  'm3-sections': '<path d="M12 3 5 19h14L12 3z"/><path d="M3 13.5 21 9" stroke-dasharray="2.5 2"/>',
  'm3-dev': '<rect x="3" y="7" width="6" height="10" rx="1"/><rect x="9" y="7" width="6" height="10" rx="1"/><rect x="15" y="7" width="6" height="10" rx="1"/>',
  'm4-iso': '<path d="M12 3 4 8v8l8 5 8-5V8l-8-5z"/><path d="M4 8l8 4 8-4M12 12v9"/>',
};

const SUN_SVG = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>`;
const MOON_SVG = `<svg viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;

const STARBURST_SVG = `<svg viewBox="0 0 40 40" width="38" height="38" fill="none" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => {
  const a = i * 30;
  const len = i % 2 === 0 ? 11 : 7.5;
  return `<rect x="18.6" y="${(4 + (11 - len)).toFixed(1)}" width="2.8" height="${len}" rx="1.4" fill="${i % 2 === 0 ? '#455b4e' : '#748c7e'}" transform="rotate(${a} 20 20)"/>`;
}).join('')}</svg>`;

// Mount skeleton HTML
const appEl = document.querySelector<HTMLDivElement>('#app')!;
appEl.innerHTML = `
  <aside class="icon-rail" aria-label="Modules">
    <div class="rail-logo" title="Live graphics">
      ${STARBURST_SVG}
    </div>
    <div class="rail-pill">
      <div class="rail-group" id="railNav"></div>
      <div class="rail-group">
        <button class="rail-btn" id="railCustomBtn" title="Visualize custom question" aria-label="Custom question">
          <svg viewBox="0 0 24 24"><path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z"/><path d="M5 19h14"/></svg>
        </button>
        <button class="rail-btn" id="railResetBtn" title="Reset lesson parameters" aria-label="Reset">
          <svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
        </button>
        <button class="rail-btn" id="railThemeBtn" title="Toggle dark theme" aria-label="Toggle dark theme">
          ${MOON_SVG}
        </button>
        <button class="rail-btn" id="railExportBtn" title="Export 2D SVG" aria-label="Export SVG">
          <svg viewBox="0 0 24 24"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>
        </button>
        <a class="rail-avatar" href="https://pranavs.online" target="_blank" rel="noopener noreferrer" title="Made by Pranav S">PS</a>
      </div>
    </div>
  </aside>

  <header class="topbar">
    <div class="brand-bar">
      <div class="brand-identity">
        <div class="mobile-logo" aria-hidden="true">${STARBURST_SVG}</div>
        <div class="brand-text">
          <div class="brand-row">
            <span class="brand-title">Live graphics</span>
            <span class="brand-lesson-badge" id="headerTitle">Solids</span>
          </div>
          <span class="brand-sub" id="stageSummary">${curriculum.syllabus.code} · ${curriculum.syllabus.scheme} · First-Angle</span>
        </div>
      </div>
      <div class="mobile-quick-actions">
        <button class="circle-icon-btn sm sage-accent" id="mobCustomBtn" title="Custom question" aria-label="Custom question">
          <svg viewBox="0 0 24 24"><path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z"/><path d="M5 19h14"/></svg>
        </button>
        <button class="circle-icon-btn sm" id="mobResetBtn" title="Reset lesson" aria-label="Reset">
          <svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
        </button>
        <button class="circle-icon-btn sm" id="mobThemeBtn" title="Toggle dark theme" aria-label="Toggle dark theme">
          ${MOON_SVG}
        </button>
        <button class="circle-icon-btn sm" id="mobExportBtn" title="Export SVG" aria-label="Export SVG">
          <svg viewBox="0 0 24 24"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>
        </button>
        <button class="circle-icon-btn sm danger" id="mobMistakeBtn" title="Toggle mistakes" aria-label="Mistakes">
          <svg viewBox="0 0 24 24"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>
        </button>
      </div>
    </div>
    <div class="header-actions">
      <div class="stage-pills" id="stagePills" role="tablist" aria-label="Lesson stages">
        <button class="stage-pill" data-stage="explore"><span class="stage-num">1. </span>Explore</button>
        <button class="stage-pill" data-stage="watch"><span class="stage-num">2. </span>Watch</button>
        <button class="stage-pill" data-stage="draw"><span class="stage-num">3. </span>Draw</button>
        <button class="stage-pill" data-stage="try"><span class="stage-num">4. </span>Try</button>
        <button class="stage-pill" data-stage="check"><span class="stage-num">5. </span>Check</button>
      </div>
      <button class="cq-trigger-btn desktop-only" id="headerCustomBtn" title="Paste any GMEST103 question to visualize">
        <svg viewBox="0 0 24 24"><path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z"/></svg>
        <span>Custom Q</span>
      </button>
      <button class="circle-icon-btn desktop-only" id="headerThemeBtn" title="Toggle dark theme" aria-label="Toggle dark theme">
        ${MOON_SVG}
      </button>
      <button class="circle-icon-btn desktop-only" id="headerGridBtn" title="Toggle grid paper" aria-label="Toggle grid">
        <svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>
      </button>
      <button class="circle-icon-btn danger desktop-only" id="headerMistakeBtn" title="Toggle common mistake overlay" aria-label="Common mistakes">
        <svg viewBox="0 0 24 24"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>
      </button>
    </div>
  </header>

  <nav class="mobile-lesson-strip" id="lessonNav" aria-label="Lessons"></nav>

  <div class="mobile-tabs" id="mobileTabs">
    <button class="mobile-tab tab-both" data-tab="both">3D + 2D</button>
    <button class="mobile-tab" data-tab="3d">3D Model</button>
    <button class="mobile-tab" data-tab="2d">2D Drawing</button>
    <button class="mobile-tab" data-tab="controls">Controls</button>
  </div>

  <main class="workspace">
    <aside class="panel" id="controlsPanel">
      <div class="panel-head">
        <span class="panel-title"><span class="dot sand"></span><span id="controlsTitle">Parameters</span></span>
        <button class="mini-btn" id="resetBtn">Reset</button>
      </div>
      <div class="sidebar-body" id="sidebarBody"></div>
    </aside>

    <section class="panel" id="panel3d">
      <div class="panel-head">
        <span class="panel-title"><span class="dot slate"></span>3D Model & Planes</span>
        <div class="chip-group">
          <button class="mini-btn" data-cam="iso">Iso</button>
          <button class="mini-btn" data-cam="front">Front</button>
          <button class="mini-btn" data-cam="top">Top</button>
          <button class="mini-btn" data-cam="side">Side</button>
          <button class="mini-btn" data-cam="sheet">Sheet</button>
        </div>
      </div>
      <div class="viewport-wrap" id="threeContainer">
        <div class="viewport-overlay" id="viewportOverlay">
          <div class="unfold-dock" id="unfoldDock">
            <button class="mini-btn primary" id="playUnfoldBtn">▶ Unfold</button>
            <label for="unfoldSlider">HP</label>
            <input type="range" id="unfoldSlider" min="0" max="100" value="0" />
            <span class="control-val" id="unfoldVal">0%</span>
          </div>
          <span class="hint-badge">Drag to orbit · Scroll to zoom</span>
        </div>
      </div>
    </section>

    <section class="panel" id="panel2d">
      <div class="panel-head">
        <span class="panel-title"><span class="dot sage"></span>2D Drafting Sheet</span>
        <div class="chip-group">
          <button class="mini-btn" id="btnGrid">Grid</button>
          <button class="mini-btn" id="btnHidden">Hidden</button>
          <button class="mini-btn" id="btnDims">Dims</button>
          <button class="mini-btn" id="btnProj">Proj</button>
          <button class="mini-btn" id="btnProfile">LSV</button>
          <button class="mini-btn danger" id="btnMistake">Mistake</button>
          <button class="mini-btn" id="btnExport">SVG ↓</button>
        </div>
      </div>
      <div class="sheet-wrap" id="svgContainer"></div>
      <div class="step-strip" id="stepStrip"></div>
      <div class="legend-row">
        <span class="legend-item"><span class="swatch"></span>Visible</span>
        <span class="legend-item"><span class="swatch hidden"></span>Hidden</span>
        <span class="legend-item"><span class="swatch axis"></span>Axis</span>
        <span class="legend-item"><span class="swatch proj"></span>Projector</span>
        <span class="legend-item"><span class="swatch cut"></span>Cut / Mistake</span>
      </div>
    </section>
  </main>

  <footer class="credits-bar" aria-label="Credits">
    <div class="credits-logos">
      <a class="credits-logo-link" href="https://pranavs.online" target="_blank" rel="noopener noreferrer" title="pase — Pranav S">
        <img class="credits-logo-pase" src="./logo.svg" alt="pase logo" width="60" height="20" />
      </a>
      <span class="credits-logo-link" title="FOSS">
        <img class="credits-logo-foss" src="./foss-logo.png" alt="FOSS logo" width="52" height="22" />
      </span>
    </div>
    <div class="credits-meta">
      <span class="credits-author">Made by <strong>Pranav S</strong></span>
      <span class="credits-sep" aria-hidden="true">·</span>
      <a href="https://pranavs.online" target="_blank" rel="noopener noreferrer">pranavs.online</a>
      <span class="credits-sep" aria-hidden="true">·</span>
      <a href="https://github.com/pase5" target="_blank" rel="noopener noreferrer">GitHub: pase5</a>
      <span class="credits-sep" aria-hidden="true">·</span>
      <a href="https://www.linkedin.com/in/pranavs5/" target="_blank" rel="noopener noreferrer">LinkedIn</a>
    </div>
    <nav class="credits-links" aria-label="Resources and policies">
      <a href="./guides.html">Guides</a>
      <span class="credits-sep" aria-hidden="true">·</span>
      <a href="./about.html">About</a>
      <span class="credits-sep" aria-hidden="true">·</span>
      <a href="./privacy.html">Privacy</a>
      <span class="credits-sep" aria-hidden="true">·</span>
      <a href="./terms.html">Terms</a>
      <span class="credits-sep" aria-hidden="true">·</span>
      <a href="./contact.html">Contact</a>
      <span class="credits-sep" aria-hidden="true">·</span>
      <a href="https://forms.gle/qaE6fCWrcC4H4qxk7" target="_blank" rel="noopener noreferrer" title="Website Issue Report Form">Report Issue</a>
    </nav>
  </footer>

  <div class="buddy-root" id="buddyRoot">
    <div class="buddy-card" id="buddyCard" role="dialog" aria-label="Mew — Study Buddy" aria-hidden="true">
      <div class="buddy-head">
        <div class="buddy-id">
          <img class="buddy-avatar-sm" src="./study-buddy.jpg" alt="Mew" width="38" height="38" />
          <div>
            <div class="buddy-name">Mew <span class="buddy-streak" id="buddyStreak">🔥 0</span></div>
            <div class="buddy-role" id="buddyRole">GMEST103 Study Buddy</div>
          </div>
        </div>
        <div class="buddy-head-actions">
          <button type="button" class="circle-icon-btn sm" id="buddySpeakBtn" title="Read tip aloud" aria-label="Speak tip">
            <svg viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>
          </button>
          <button type="button" class="circle-icon-btn sm" id="buddyCloseBtn" aria-label="Close Mew">
            <svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>

      <div class="buddy-tabs four">
        <button type="button" class="buddy-tab active" data-btab="chat">Ask</button>
        <button type="button" class="buddy-tab" data-btab="pyq">PYQ</button>
        <button type="button" class="buddy-tab" data-btab="tips">Tips</button>
        <button type="button" class="buddy-tab" data-btab="quiz">Quiz</button>
      </div>

      <div class="buddy-body" id="buddyBody"></div>
    </div>

    <button type="button" class="buddy-fab" id="buddyFab" title="Ask Mew" aria-label="Open Mew">
      <img src="./study-buddy.jpg" alt="Mew avatar" width="54" height="54" />
      <span class="buddy-dot" aria-hidden="true"></span>
    </button>
  </div>

  <div class="cq-backdrop" id="customQModal" aria-hidden="true" role="dialog" aria-modal="true" aria-labelledby="cqModalTitle">
    <div class="cq-modal">
      <div class="cq-modal-head">
        <div>
          <h2 class="cq-title" id="cqModalTitle">Visualize Custom Question</h2>
          <p class="cq-sub">Analyzed exclusively via Google Gemini API, then solved with our exact 3D &amp; BIS drafting engines.</p>
        </div>
        <button class="circle-icon-btn sm" id="cqCloseBtn" aria-label="Close">
          <svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="cq-body">
        <textarea id="cqInput" class="cq-textarea" rows="3" placeholder="e.g. A hexagonal pyramid of base edge 25 mm and axis height 60 mm rests on HP with its axis inclined at 45° to HP and 30° to VP."></textarea>
        <div class="cq-samples-wrap">
          <span class="cq-label">Try a sample</span>
          <div class="cq-samples" id="cqSamples">
            ${SAMPLE_QUESTIONS.map((s, i) => `<button type="button" class="mini-btn" data-sample="${i}">${s.tag}</button>`).join('')}
          </div>
        </div>
        <div class="cq-preview" id="cqPreview"></div>
     
      </div>
      <div class="cq-foot">
        <button type="button" class="mini-btn" id="cqClearBtn">Clear</button>
        <button type="button" class="mini-btn primary cq-submit" id="cqApplyBtn">Visualize in 3D &amp; 2D →</button>
      </div>
    </div>
  </div>
`;

const railNavEl = document.getElementById('railNav')!;
const headerTitleEl = document.getElementById('headerTitle')!;
const lessonNavEl = document.getElementById('lessonNav')!;
const stagePillsEl = document.getElementById('stagePills')!;
const stageSummaryEl = document.getElementById('stageSummary')!;
const mobileTabsEl = document.getElementById('mobileTabs')!;
const sidebarBodyEl = document.getElementById('sidebarBody')!;
const controlsTitleEl = document.getElementById('controlsTitle')!;
const svgContainerEl = document.getElementById('svgContainer')!;
const stepStripEl = document.getElementById('stepStrip')!;
const unfoldSlider = document.getElementById('unfoldSlider') as HTMLInputElement;
const unfoldVal = document.getElementById('unfoldVal')!;
const playUnfoldBtn = document.getElementById('playUnfoldBtn') as HTMLButtonElement;
const unfoldDock = document.getElementById('unfoldDock')!;

const viewport = new GraphicsViewport(document.getElementById('threeContainer')!, (p) => {
  state.unfoldProgress = p;
  unfoldSlider.value = String(Math.round(p * 100));
  unfoldVal.textContent = `${Math.round(p * 100)}%`;
  playUnfoldBtn.textContent = p >= 0.98 ? '↺ Fold 3D' : '▶ Unfold';
});

function stopAutoPlay(): void {
  if (state.autoPlayTimer !== null) {
    window.clearInterval(state.autoPlayTimer);
    state.autoPlayTimer = null;
  }
}

function selectLesson(id: string): void {
  stopAutoPlay();
  state.lessonId = id;
  state.drawStep = 1;
  state.hintsRevealed = 0;
  state.tryStatus = '';
  state.tryFeedback = '';
  state.showMistake = state.stage === 'check';

  const lesson = currentLesson();
  if (lesson.mode === 'point') Object.assign(state.point, lesson.defaults);
  else if (lesson.mode === 'line') Object.assign(state.line, lesson.defaults);
  else if (lesson.mode === 'solid') Object.assign(state.solid, lesson.defaults);
  else if (lesson.mode === 'section' || lesson.mode === 'development') Object.assign(state.section, lesson.defaults);
  else if (lesson.mode === 'isometric') Object.assign(state.iso, lesson.defaults);

  if (lesson.mode === 'isometric') {
    viewport.setCameraPreset('iso');
  } else {
    viewport.showOrthoPlanes();
    viewport.setUnfoldProgress(state.stage === 'watch' ? 0 : 0);
    viewport.setCameraPreset('iso');
  }
  renderAll();
}

function selectStage(stage: Stage): void {
  stopAutoPlay();
  state.stage = stage;
  state.showMistake = stage === 'check';

  const lesson = currentLesson();
  if (stage === 'watch' && lesson.mode !== 'isometric') {
    viewport.setUnfoldProgress(0);
    viewport.animateUnfoldTo(1, 2800);
    if (window.innerWidth <= 720) state.mobileTab = '3d';
  } else if (stage === 'draw') {
    state.drawStep = 1;
    if (window.innerWidth <= 720) state.mobileTab = '2d';
  } else if (stage === 'try') {
    if (window.innerWidth <= 720) state.mobileTab = 'controls';
  } else if (stage === 'check') {
    if (window.innerWidth <= 720) state.mobileTab = '2d';
  }
  renderAll();
}

function applyToolbarState(): void {
  document.getElementById('btnGrid')!.classList.toggle('active', state.showGrid);
  document.getElementById('btnHidden')!.classList.toggle('active', state.showHidden);
  document.getElementById('btnDims')!.classList.toggle('active', state.showDimensions);
  document.getElementById('btnProj')!.classList.toggle('active', state.showProjectors);
  document.getElementById('btnProfile')!.classList.toggle('active', state.showProfileView);
  document.getElementById('btnMistake')!.classList.toggle('active', state.showMistake);
  document.getElementById('headerGridBtn')?.classList.toggle('active', state.showGrid);
  document.getElementById('headerMistakeBtn')?.classList.toggle('active', state.showMistake);
  document.getElementById('mobMistakeBtn')?.classList.toggle('active', state.showMistake);

  const lesson = currentLesson();
  unfoldDock.style.display = lesson.mode === 'isometric' ? 'none' : 'flex';

  // Toggle profile / hidden buttons appropriately
  const isSolid = lesson.mode === 'solid';
  (document.getElementById('btnProfile') as HTMLButtonElement).style.display = isSolid ? '' : 'none';
  (document.getElementById('btnProj') as HTMLButtonElement).style.display = isSolid ? '' : 'none';
  (document.getElementById('btnHidden') as HTMLButtonElement).style.display = isSolid ? '' : 'none';

  // Mobile / tablet visibility
  const w = window.innerWidth;
  if (w <= 720 && state.mobileTab === 'both') {
    state.mobileTab = '3d';
  }
  const showBoth = w > 720 && w <= 1060 && state.mobileTab === 'both';
  document.getElementById('panel3d')!.classList.toggle('mobile-show', showBoth || state.mobileTab === '3d');
  document.getElementById('panel2d')!.classList.toggle('mobile-show', showBoth || state.mobileTab === '2d');
  document.getElementById('controlsPanel')!.classList.toggle('mobile-show', state.mobileTab === 'controls');
  document.querySelector('.workspace')!.classList.toggle('tablet-split', showBoth);
  mobileTabsEl.querySelectorAll('.mobile-tab').forEach((btn) => {
    btn.classList.toggle('active', (btn as HTMLElement).dataset.tab === state.mobileTab);
  });
}

function renderTopChrome(): void {
  const cur = currentLesson();
  headerTitleEl.textContent = cur.title.split('(')[0].trim();

  railNavEl.innerHTML = LESSONS.map(
    (l) => `<button class="rail-btn ${l.id === state.lessonId ? 'active' : ''}" data-lesson="${l.id}" title="${l.module}: ${l.title}" aria-label="${l.title}">
      <svg viewBox="0 0 24 24">${LESSON_ICONS[l.id] ?? '<circle cx="12" cy="12" r="5"/>'}</svg>
    </button>`,
  ).join('');
  railNavEl.querySelectorAll('.rail-btn').forEach((btn) => {
    btn.addEventListener('click', () => selectLesson((btn as HTMLElement).dataset.lesson!));
  });

  lessonNavEl.innerHTML = LESSONS.map(
    (l) => `<button class="lesson-chip ${l.id === state.lessonId ? 'active' : ''}" data-lesson="${l.id}">
      <span class="mod-tag">${l.module.replace('Module ', 'M')}</span>${l.title.split('(')[0].trim()}
    </button>`,
  ).join('');
  lessonNavEl.querySelectorAll('.lesson-chip').forEach((btn) => {
    btn.addEventListener('click', () => selectLesson((btn as HTMLElement).dataset.lesson!));
  });

  stagePillsEl.querySelectorAll('.stage-pill').forEach((btn) => {
    btn.classList.toggle('active', (btn as HTMLElement).dataset.stage === state.stage);
  });
  stageSummaryEl.textContent = `${curriculum.syllabus.code} · ${cur.module} · ${cur.summary}`;

  // Dynamic SEO title & description per active lesson (supports ?lesson= deep links)
  const shortTitle = cur.title.split('(')[0].trim();
  document.title = `${shortTitle} — Live graphics (${curriculum.syllabus.code})`;
  const descEl = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (descEl) {
    descEl.content = `${cur.module}: ${shortTitle}. ${cur.summary} Interactive 3D model, unfolding planes, and BIS IS:10714 2D SVG drawings.`;
  }
  const canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonicalEl) {
    canonicalEl.href = cur.id === 'm2-solids'
      ? 'https://graph.pranavs.online/'
      : `https://graph.pranavs.online/?lesson=${cur.id}`;
  }
}

function renderVisuals(): void {
  const lesson = currentLesson();
  const activeStep = state.stage === 'draw' ? state.drawStep : 0;
  let svg = '';

  if (lesson.mode === 'point') {
    const model = buildPointModel(state.point);
    viewport.showOrthoPlanes();
    viewport.renderPoint(model);
    svg = renderPointSvg(model, {
      showGrid: state.showGrid,
      showDimensions: state.showDimensions,
      showMistake: state.showMistake,
      step: activeStep,
    });
  } else if (lesson.mode === 'line') {
    const model =
      state.activeCustomQuestion?.solvedLine
        ? buildLineModelFromSolved(state.activeCustomQuestion.solvedLine)
        : buildLineModel(state.line);
    viewport.showOrthoPlanes();
    viewport.renderLine(model);
    svg = renderLineSvg(model, {
      showGrid: state.showGrid,
      showDimensions: state.showDimensions,
      showMistake: state.showMistake,
      step: activeStep,
    });
  } else if (lesson.mode === 'solid') {
    const model = buildSolid(state.solid);
    viewport.showOrthoPlanes();
    viewport.renderSolid(model, state.showProfileView);
    svg = renderSolidSvg(model, {
      showGrid: state.showGrid,
      showHidden: state.showHidden,
      showDimensions: state.showDimensions,
      showProjectors: state.showProjectors,
      showLabels: state.showLabels,
      showProfileView: state.showProfileView,
      showMistake: state.showMistake,
      step: activeStep,
    });
  } else if (lesson.mode === 'section' || lesson.mode === 'development') {
    const model = buildSectionModel(state.section);
    viewport.showOrthoPlanes();
    viewport.renderSection(model);
    viewport.setCutLift(state.cutLiftOffset);
    svg = renderSectionSvg(
      model,
      {
        showGrid: state.showGrid,
        showDimensions: state.showDimensions,
        showMistake: state.showMistake,
        step: activeStep,
      },
      lesson.mode === 'development' ? 'development' : 'section',
    );
  } else {
    const model = buildIsoModel(state.iso);
    viewport.renderIsometric(model);
    svg = renderIsoSvg(model, {
      showGrid: state.showGrid,
      showDimensions: state.showDimensions,
      showMistake: state.showMistake,
      step: activeStep,
    });
  }

  svgContainerEl.innerHTML = svg;
  renderStepStrip();
}

function renderStepStrip(): void {
  const lesson = currentLesson();
  if (state.stage !== 'draw') {
    stepStripEl.style.display = 'none';
    return;
  }
  stepStripEl.style.display = 'flex';
  const total = lesson.steps.length;
  const idx = Math.max(1, Math.min(total, state.drawStep));
  const cur = lesson.steps[idx - 1];

  stepStripEl.innerHTML = `
    <div class="step-info">
      <div class="step-title">Step ${idx}/${total}: ${cur.title}</div>
      <div class="step-reason">${cur.reason}</div>
    </div>
    <div class="step-controls">
      <button class="mini-btn" id="stepPrev" ${idx <= 1 ? 'disabled' : ''}>← Prev</button>
      <button class="mini-btn primary" id="stepAuto">${state.autoPlayTimer ? '⏸ Pause' : '▶ Auto'}</button>
      <button class="mini-btn" id="stepNext" ${idx >= total ? 'disabled' : ''}>Next →</button>
    </div>
  `;

  document.getElementById('stepPrev')?.addEventListener('click', () => {
    stopAutoPlay();
    state.drawStep = Math.max(1, state.drawStep - 1);
    renderVisuals();
  });
  document.getElementById('stepNext')?.addEventListener('click', () => {
    stopAutoPlay();
    state.drawStep = Math.min(total, state.drawStep + 1);
    renderVisuals();
  });
  document.getElementById('stepAuto')?.addEventListener('click', () => {
    if (state.autoPlayTimer) {
      stopAutoPlay();
      renderStepStrip();
      return;
    }
    if (state.drawStep >= total) state.drawStep = 1;
    renderVisuals();
    state.autoPlayTimer = window.setInterval(() => {
      if (state.drawStep >= total) {
        stopAutoPlay();
        renderStepStrip();
        return;
      }
      state.drawStep++;
      renderVisuals();
    }, 2100);
    renderStepStrip();
  });
}

function sliderHtml(id: string, label: string, min: number, max: number, step: number, value: number, unit = ''): string {
  return `
    <div class="control-row">
      <div class="control-label">
        <span>${label}</span>
        <span class="control-val" id="${id}-val">${value}${unit}</span>
      </div>
      <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}" />
    </div>
  `;
}

function bindSlider(id: string, unit: string, onChange: (val: number) => void): void {
  const input = document.getElementById(id) as HTMLInputElement | null;
  const valEl = document.getElementById(`${id}-val`);
  if (!input) return;
  input.addEventListener('input', () => {
    const v = Number(input.value);
    if (valEl) valEl.textContent = `${v}${unit}`;
    onChange(v);
    renderVisuals();
  });
}

function checkChallenge(): void {
  const c = currentLesson().challenge.check;
  const tol = Number(c.tolerance ?? 3);
  let ok = false;
  let msg = '';

  if (c.type === 'point') {
    ok = Math.abs(state.point.y - Number(c.y)) <= tol && Math.abs(state.point.z - Number(c.z)) <= tol;
    msg = ok
      ? `Correct! Point is at (${state.point.y} mm, ${state.point.z} mm) in the 3rd Quadrant.`
      : `Not quite yet: currently y=${state.point.y} mm, z=${state.point.z} mm. Check the hints below.`;
  } else if (c.type === 'line') {
    ok =
      Math.abs(state.line.trueLength - Number(c.trueLength)) <= tol &&
      Math.abs(state.line.thetaDeg - Number(c.thetaDeg)) <= tol &&
      Math.abs(state.line.phiDeg - Number(c.phiDeg)) <= tol;
    msg = ok
      ? 'Spot on! True Length, θ, and φ all match — compare FVL and TVL against TL.'
      : `Adjust to match TL=${c.trueLength} mm, θ=${c.thetaDeg}°, φ=${c.phiDeg}°.`;
  } else if (c.type === 'solid') {
    ok =
      state.solid.kind === c.kind &&
      state.solid.sides === Number(c.sides) &&
      Math.abs(state.solid.tiltDeg - Number(c.tiltDeg)) <= tol;
    msg = ok
      ? 'Exact match! Notice how the hexagonal base foreshortens in TV while hidden back edges turn dashed.'
      : `Target: ${c.kind} with ${c.sides} sides tilted at ${c.tiltDeg}°.`;
  } else if (c.type === 'section') {
    ok =
      state.section.kind === c.kind &&
      Math.abs(state.section.cutAngleDeg - Number(c.cutAngleDeg)) <= tol &&
      Math.abs(state.section.cutHeight - Number(c.cutHeight)) <= tol;
    msg = ok
      ? 'Awesome! That elliptical section is a classic GMEST103 Module 3 question.'
      : `Target: ${c.kind}, cut angle ${c.cutAngleDeg}°, height ${c.cutHeight} mm.`;
  } else if (c.type === 'development') {
    ok = state.section.kind === c.kind && state.section.sides === Number(c.sides);
    msg = ok
      ? 'Correct! Notice how the development switches automatically to the Radial-Line Method.'
      : `Target: ${c.kind} with ${c.sides} sides.`;
  } else if (c.type === 'isometric') {
    ok = state.iso.shape === c.shape && state.iso.useIsoScale === Boolean(c.useIsoScale);
    msg = ok
      ? 'Correct! Notice the prism shrinks by 0.8165 while the sphere keeps its TRUE radius R.'
      : 'Select "Prism + Sphere" and enable Isometric Projection (×0.8165).';
  }

  state.tryStatus = ok ? 'pass' : 'retry';
  state.tryFeedback = msg;
  renderSidebar();
}

function renderSidebar(): void {
  const lesson = currentLesson();
  controlsTitleEl.textContent = `${lesson.module} · Controls`;

  const parts: string[] = [];

  // Active custom question card (shown right at the top when visualized from user text)
  if (state.activeCustomQuestion) {
    const q = state.activeCustomQuestion;
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const sourceBadge = `<span class="cq-source-tag ai">AI · Gemini</span>`;
    const stepsHtml = q.derivationSteps.length > 0
      ? `<ul class="cq-steps">${q.derivationSteps.map((st) => `<li>${esc(st)}</li>`).join('')}</ul>`
      : '';
    parts.push(`
      <div class="section-card slate">
        <div class="cq-active-head">
          <span class="card-heading">${esc(q.modeLabel)} ${sourceBadge}</span>
          <div class="chip-group">
            <button class="mini-btn" id="cqEditActiveBtn">Edit</button>
            <button class="mini-btn" id="cqDismissActiveBtn" aria-label="Clear custom question">×</button>
          </div>
        </div>
        <p class="note-p cq-active-text">${esc(q.raw)}</p>
        ${stepsHtml}
        ${q.warnings.length > 0 ? `<p class="note-p cq-active-warn">${esc(q.warnings[0])}</p>` : ''}
      </div>
    `);
  }

  // Signature Sage-Gradient Hero Readout Card (inspired by reference Activity card)
  let heroLabel = 'Axis ∠HP (θ)';
  let heroVal = '55°';
  let heroSub = `${lesson.module} · First-Angle`;
  if (lesson.mode === 'point') {
    const pm = buildPointModel(state.point);
    heroLabel = 'Location';
    heroVal = pm.quadrant.replace(' Quadrant', '');
    heroSub = pm.description;
  } else if (lesson.mode === 'line') {
    const lm = buildLineModel(state.line);
    heroLabel = 'True Length (TL)';
    heroVal = `${formatMm(state.line.trueLength)} mm`;
    heroSub = `θ=${formatDeg(state.line.thetaDeg)} · φ=${formatDeg(lm.effectivePhiDeg)}`;
  } else if (lesson.mode === 'solid') {
    const sm = buildSolid(state.solid);
    heroLabel = 'Axis ∠HP (θ)';
    heroVal = formatDeg(sm.axisAngleHP);
    heroSub = `True ∠VP φ=${formatDeg(sm.axisTrueVP)} · H=${formatMm(state.solid.height)} mm`;
  } else if (lesson.mode === 'section' || lesson.mode === 'development') {
    const secM = buildSectionModel(state.section);
    heroLabel = lesson.mode === 'development' ? 'Dev Method' : `True Shape · ${secM.cutPolygonName}`;
    heroVal = lesson.mode === 'development'
      ? (secM.devMethod === 'parallel' ? 'Parallel' : 'Radial')
      : `${secM.trueShapeLength.toFixed(2)}×${secM.trueShapeWidth.toFixed(2)}`;
    heroSub = `${secM.isCurved ? secM.cutPolygonName : `${secM.cutPolygon3D.length} sides`} · Cut θ=${formatDeg(state.section.cutAngleDeg)} · ${(state.section.cutPlaneMode ?? 'AIP') === 'AVP' ? `d=${formatMm(secM.avpOffsetY)} mm` : `h=${formatMm(state.section.cutHeight)} mm`}`;
  } else {
    const im = buildIsoModel(state.iso);
    heroLabel = state.iso.useIsoScale ? 'Iso Projection' : 'Iso View (1:1)';
    heroVal = `×${im.scaleFactor.toFixed(4)}`;
    heroSub = `Edge ${formatMm(state.iso.size)} → ${formatMm(im.effectiveSize)} mm`;
  }

  parts.push(`
    <div class="hero-stat-card">
      <div>
        <div class="hero-stat-label">${heroLabel}</div>
        <div class="hero-stat-value">${heroVal}</div>
        <div class="hero-stat-sub">${heroSub}</div>
      </div>
      <svg class="hero-spark" viewBox="0 0 68 36" fill="none" aria-hidden="true">
        <path d="M4 28 C14 28, 16 10, 26 12 C36 14, 34 30, 44 26 C52 23, 55 8, 64 9" stroke="rgba(255,255,255,0.88)" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="64" cy="9" r="3" fill="#ffffff"/>
      </svg>
    </div>
  `);

  // Stage-specific top callout card
  if (state.stage === 'watch') {
    parts.push(`
      <div class="section-card sage">
        <div class="card-heading">Watch: Unfold Reference Planes</div>
        <p class="note-p">Press <b>Unfold</b> on the 3D viewport to shoot perpendicular projectors onto VP & HP, then hinge HP downward 90° around the XY line to match the 2D drawing sheet.</p>
        <div class="chip-group">
          <button class="mini-btn primary" id="sbUnfoldBtn">▶ Play Unfold</button>
          <button class="mini-btn" id="sbSheetBtn">Face Flat Sheet</button>
        </div>
      </div>
    `);
  } else if (state.stage === 'draw') {
    parts.push(`
      <div class="section-card slate">
        <div class="card-heading">Draw: Step-by-Step Guide</div>
        <p class="note-p">Use <b>Prev / Next / Auto</b> below the 2D SVG sheet to construct the drawing one stage at a time. Current step is highlighted in forest sage.</p>
        <div class="chip-group">
          ${lesson.steps.map((_, i) => `<button class="mini-btn ${state.drawStep === i + 1 ? 'active' : ''}" data-stepjump="${i + 1}">${i + 1}</button>`).join('')}
        </div>
      </div>
    `);
  } else if (state.stage === 'try') {
    parts.push(`
      <div class="section-card ${state.tryStatus === 'pass' ? 'sage' : 'sand'}">
        <div class="card-heading">Try: Guided Challenge</div>
        <p class="note-p"><b>Task:</b> ${lesson.challenge.prompt}</p>
        <div class="chip-group">
          <button class="mini-btn primary" id="checkChallengeBtn">Check Answer</button>
          <button class="mini-btn" id="hintBtn" ${state.hintsRevealed >= lesson.challenge.hints.length ? 'disabled' : ''}>
            Hint (${state.hintsRevealed}/${lesson.challenge.hints.length})
          </button>
        </div>
        ${state.tryFeedback ? `<p class="note-p" style="font-weight:600;color:${state.tryStatus === 'pass' ? '#3d5a4b' : '#8a6537'}">${state.tryFeedback}</p>` : ''}
        ${state.hintsRevealed > 0 ? `<ul class="hint-list">${lesson.challenge.hints.slice(0, state.hintsRevealed).map((h) => `<li>${h}</li>`).join('')}</ul>` : ''}
      </div>
    `);
  } else if (state.stage === 'check') {
    parts.push(`
      <div class="section-card rose">
        <div class="card-heading">Check: Common Mistakes</div>
        <ul class="mistake-list">${lesson.mistakes.map((m) => `<li>${m}</li>`).join('')}</ul>
        <button class="mini-btn danger ${state.showMistake ? 'active' : ''}" id="sbMistakeToggle">
          ${state.showMistake ? 'Hide Mistake Overlay' : 'Show Mistake Overlay'}
        </button>
      </div>
      <div class="section-card sage">
        <div class="card-heading">GMEST103 Exam Tip</div>
        <p class="note-p">${lesson.examTip}</p>
      </div>
    `);
  }

  // Shape / parameter controls per module
  if (lesson.mode === 'point') {
    const pm = buildPointModel(state.point);
    parts.push(`
      <div class="section-card">
        <div class="card-heading">Point Position</div>
        ${sliderHtml('ptY', 'Distance from VP (+front / −behind)', -35, 35, 1, state.point.y, ' mm')}
        ${sliderHtml('ptZ', 'Height from HP (+above / −below)', -35, 35, 1, state.point.z, ' mm')}
        <div class="chip-group">
          <button class="mini-btn" data-quad="1">1st Q</button>
          <button class="mini-btn" data-quad="2">2nd Q</button>
          <button class="mini-btn" data-quad="3">3rd Q</button>
          <button class="mini-btn" data-quad="4">4th Q</button>
        </div>
        <div class="stat-grid">
          <div class="stat-box"><div class="stat-k">Quadrant</div><div class="stat-v">${pm.quadrant.replace(' Quadrant', '')}</div></div>
          <div class="stat-box"><div class="stat-k">FV / TV</div><div class="stat-v">${pm.fv.v >= 0 ? '↑' : '↓'} / ${pm.tv.v >= 0 ? '↑' : '↓'}</div></div>
        </div>
      </div>
    `);
  } else if (lesson.mode === 'line') {
    const lm = buildLineModel(state.line);
    parts.push(`
      <div class="section-card">
        <div class="card-heading">Line Parameters</div>
        ${sliderHtml('lnTL', 'True Length (TL)', 30, 80, 1, state.line.trueLength, ' mm')}
        ${sliderHtml('lnTheta', 'True Angle to HP (θ)', 0, 75, 1, state.line.thetaDeg, '°')}
        ${sliderHtml('lnPhi', 'True Angle to VP (φ)', 0, Math.max(0, 90 - state.line.thetaDeg), 1, lm.effectivePhiDeg, '°')}
        ${sliderHtml('lnHA', 'End A above HP', 0, 32, 1, state.line.hA, ' mm')}
        ${sliderHtml('lnDA', 'End A in front of VP', 0, 32, 1, state.line.dA, ' mm')}
        <div class="stat-grid">
          <div class="stat-box"><div class="stat-k">FVL (a'b')</div><div class="stat-v">${formatMm(lm.fvl)} mm</div></div>
          <div class="stat-box"><div class="stat-k">TVL (ab)</div><div class="stat-v">${formatMm(lm.tvl)} mm</div></div>
          <div class="stat-box"><div class="stat-k">Apparent α</div><div class="stat-v">${formatDeg(lm.alphaDeg)}</div></div>
          <div class="stat-box"><div class="stat-k">Apparent β</div><div class="stat-v">${formatDeg(lm.betaDeg)}</div></div>
        </div>
        ${lm.sumClamped ? `<p class="note-p" style="color:#b45309;font-size:11px">Note: θ + φ clamped to 90° (physical geometric limit).</p>` : ''}
      </div>
    `);
  } else if (lesson.mode === 'solid') {
    const sm = buildSolid(state.solid);
    const isCurved = state.solid.kind === 'cylinder' || state.solid.kind === 'cone';
    parts.push(`
      <div class="section-card">
        <div class="card-heading">Solid Geometry</div>
        <div class="segmented cols-4">
          ${(['prism', 'pyramid', 'cylinder', 'cone'] as SolidKind[]).map((k) => `<button class="seg-btn ${state.solid.kind === k ? 'active' : ''}" data-solidkind="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}
        </div>
        ${!isCurved ? sliderHtml('solSides', 'Base Sides', 3, 6, 1, state.solid.sides, '') : ''}
        ${!isCurved && state.solid.sides === 4 ? `<label class="toggle-row"><input type="checkbox" id="solRect" ${state.solid.rectangular ? 'checked' : ''} /> Rectangular base (width 20 mm)</label>` : ''}
        ${sliderHtml('solSize', isCurved ? 'Diameter (Ø)' : 'Base Edge Size', 16, 80, 1, state.solid.baseSize, ' mm')}
        ${sliderHtml('solHeight', 'Axis Height', 24, 100, 1, state.solid.height, ' mm')}
      </div>
      <div class="section-card">
        <div class="card-heading">Inclinations & Orientation</div>
        ${sliderHtml('solBaseAng', 'Base Rotation in HP', 0, 90, 1, state.solid.baseAngleDeg, '°')}
        ${sliderHtml('solTilt', 'Tilt from Vertical (90° − θ)', 0, 90, 1, state.solid.tiltDeg, '°')}
        ${sliderHtml('solTurn', 'Turn about Vertical (to VP)', 0, 80, 1, state.solid.turnDeg, '°')}
        <div class="stat-grid">
          <div class="stat-box"><div class="stat-k">Axis ∠HP (θ)</div><div class="stat-v">${formatDeg(sm.axisAngleHP)}</div></div>
          <div class="stat-box"><div class="stat-k">True ∠VP (φ)</div><div class="stat-v">${formatDeg(sm.axisTrueVP)}</div></div>
        </div>
      </div>
      <div class="section-card">
        <div class="card-heading">Drafting Layers</div>
        <div class="toggle-grid">
          <label class="toggle-row"><input type="checkbox" id="chkHidden" ${state.showHidden ? 'checked' : ''}/> Hidden lines</label>
          <label class="toggle-row"><input type="checkbox" id="chkDims" ${state.showDimensions ? 'checked' : ''}/> Dimensions</label>
          <label class="toggle-row"><input type="checkbox" id="chkProj" ${state.showProjectors ? 'checked' : ''}/> Projectors</label>
          <label class="toggle-row"><input type="checkbox" id="chkLabels" ${state.showLabels ? 'checked' : ''}/> Labels</label>
          <label class="toggle-row"><input type="checkbox" id="chkProfile" ${state.showProfileView ? 'checked' : ''}/> Side View (PP)</label>
          <label class="toggle-row"><input type="checkbox" id="chkGrid" ${state.showGrid ? 'checked' : ''}/> Grid paper</label>
        </div>
      </div>
    `);
  } else if (lesson.mode === 'section' || lesson.mode === 'development') {
    const isCurved = state.section.kind === 'cylinder' || state.section.kind === 'cone';
    const isAVP = (state.section.cutPlaneMode ?? 'AIP') === 'AVP';
    const secM = buildSectionModel(state.section);
    const perpPresetDeg = state.section.sides === 6 ? 30 : state.section.sides === 4 ? 45 : 270;
    const perpPresetLabel = state.section.sides === 4 ? 'Edges 45° to VP (45°)' : state.section.sides === 6 ? 'Sides ⊥ VP (30°)' : 'Edge ⊥ VP (270°)';
    const maxOffset = Math.max(5, Math.floor(secM.baseRadius - 1));
    const avpOffsetVal = Math.max(-maxOffset, Math.min(maxOffset, Math.round(state.section.cutPlaneOffset ?? 0)));
    parts.push(`
      <div class="section-card">
        <div class="card-heading">Cut Solid Settings</div>
        <div class="segmented cols-4">
          ${(['prism', 'pyramid', 'cylinder', 'cone'] as SolidKind[]).map((k) => `<button class="seg-btn ${state.section.kind === k ? 'active' : ''}" data-seckind="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}
        </div>
        ${!isCurved ? sliderHtml('secSides', 'Base Sides', 3, 6, 1, state.section.sides, '') : ''}
        ${!isCurved && state.section.kind === 'pyramid' ? `<div class="chip-group" style="margin-top:2px">
          <button class="mini-btn ${(state.section.restingMode ?? 'base_on_hp') === 'base_on_hp' ? 'active' : ''}" data-secrest="base_on_hp">Base</button>
          <button class="mini-btn ${state.section.restingMode === 'resting_on_triangular_face' ? 'active' : ''}" data-secrest="resting_on_triangular_face">Slant Face</button>
          <button class="mini-btn ${state.section.restingMode === 'resting_on_slant_edge' ? 'active' : ''}" data-secrest="resting_on_slant_edge">Slant Edge</button>
          <button class="mini-btn ${state.section.restingMode === 'freely_suspended_corner' ? 'active' : ''}" data-secrest="freely_suspended_corner">Suspended</button>
        </div>` : ''}
        <div class="chip-group" style="margin-top:2px">
          <button class="mini-btn ${!isAVP ? 'active' : ''}" data-cutmode="AIP">AIP (⊥ VP)</button>
          <button class="mini-btn ${isAVP ? 'active' : ''}" data-cutmode="AVP">AVP (⊥ HP)</button>
        </div>
        ${!isCurved ? `<div class="chip-group">
          <button class="mini-btn ${Math.abs(state.section.baseAngleDeg % 360) < 1 ? 'active' : ''}" id="secOrientPar">Sides ∥ VP (0°)</button>
          <button class="mini-btn ${Math.abs(((state.section.baseAngleDeg % 360) + 360) % 360 - perpPresetDeg) < 1 ? 'active' : ''}" id="secOrientPerp">${perpPresetLabel}</button>
        </div>` : ''}
        ${sliderHtml('secBaseAng', 'Base Rotation in HP', 0, 360, 1, ((state.section.baseAngleDeg % 360) + 360) % 360, '°')}
        ${sliderHtml('secSize', isCurved ? 'Diameter (Ø)' : 'Base Edge', 18, 80, 1, state.section.baseSize, ' mm')}
        ${sliderHtml('secHeight', 'Axis Height', 28, 100, 1, state.section.height, ' mm')}
        ${isAVP
          ? sliderHtml('secCutOff', 'Offset from Axis (d)', -maxOffset, maxOffset, 1, avpOffsetVal, ' mm')
          : sliderHtml('secCutH', 'Cut Plane Height (h)', 8, Math.max(20, state.section.height - 8), 1, state.section.cutHeight, ' mm')}
        ${sliderHtml('secCutAng', 'Cutting Plane Angle (θ)', 0, 70, 1, state.section.cutAngleDeg, '°')}
        ${sliderHtml('secLift', 'Lift Removed Top (3D)', 0, 40, 1, state.cutLiftOffset, ' mm')}
        <div class="stat-grid">
          <div class="stat-box"><div class="stat-k">Section Shape</div><div class="stat-v">${secM.isCurved ? secM.cutPolygonName : `${secM.cutPolygonName} (${secM.cutPolygon3D.length})`}</div></div>
          <div class="stat-box"><div class="stat-k">True Cut L×W</div><div class="stat-v">${secM.trueShapeLength.toFixed(1)}×${secM.trueShapeWidth.toFixed(1)}</div></div>
        </div>
      </div>
    `);
  } else {
    const isoOpts: { id: IsoShapeKind; label: string }[] = [
      { id: 'cube', label: 'Cube' },
      { id: 'prism-square', label: 'Square Prism' },
      { id: 'prism-pentagonal', label: 'Pentagonal Prism' },
      { id: 'prism-hexagonal', label: 'Hexagonal Prism' },
      { id: 'prism-horizontal', label: 'Horizontal Prism' },
      { id: 'pyramid-square', label: 'Square Pyramid' },
      { id: 'pyramid-pentagonal', label: 'Pentagonal Pyramid' },
      { id: 'pyramid-hexagonal', label: 'Hexagonal Pyramid' },
      { id: 'frustum-cone', label: 'Frustum of Cone' },
      { id: 'frustum-pyramid', label: 'Frustum of Pyramid' },
      { id: 'cylinder', label: 'Cylinder' },
      { id: 'cylinder-horizontal', label: 'Horizontal Cylinder' },
      { id: 'cone', label: 'Cone' },
      { id: 'sphere', label: 'Sphere' },
      { id: 'hemisphere', label: 'Hemisphere (Flat Up)' },
      { id: 'hemisphere-down', label: 'Hemisphere (Flat Down)' },
      { id: 'prism-sphere', label: 'Prism + Sphere' },
      { id: 'prism-cylinder', label: 'Prism + Cylinder' },
    ];
    const im = buildIsoModel(state.iso);
    parts.push(`
      <div class="section-card">
        <div class="card-heading">Isometric Solid</div>
        <select id="isoShapeSel">
          ${isoOpts.map((o) => `<option value="${o.id}" ${state.iso.shape === o.id ? 'selected' : ''}>${o.label}</option>`).join('')}
        </select>
        <div class="segmented" style="margin-top:4px">
          <button class="seg-btn ${state.iso.useIsoScale ? 'active' : ''}" id="isoScaleOn">Projection (×0.8165)</button>
          <button class="seg-btn ${!state.iso.useIsoScale ? 'active' : ''}" id="isoScaleOff">View (True 1:1)</button>
        </div>
        ${sliderHtml('isoSize', 'Base Size / Diameter', 20, 80, 1, state.iso.size, ' mm')}
        ${sliderHtml('isoHeight', 'Height', 25, 100, 1, state.iso.height, ' mm')}
        <div class="stat-grid">
          <div class="stat-box"><div class="stat-k">Scale Factor</div><div class="stat-v">${im.scaleFactor.toFixed(4)}</div></div>
          <div class="stat-box"><div class="stat-k">Iso Edge</div><div class="stat-v">${formatMm(im.effectiveSize)} mm</div></div>
        </div>
      </div>
    `);
  }

  sidebarBodyEl.innerHTML = parts.join('');
  bindSidebarEvents();
}

function bindSidebarEvents(): void {
  document.getElementById('cqEditActiveBtn')?.addEventListener('click', () => openCustomModal());
  document.getElementById('cqDismissActiveBtn')?.addEventListener('click', () => {
    state.activeCustomQuestion = null;
    renderSidebar();
  });
  document.getElementById('sbUnfoldBtn')?.addEventListener('click', () => viewport.animateUnfoldTo(1, 2600));
  document.getElementById('sbSheetBtn')?.addEventListener('click', () => {
    viewport.setUnfoldProgress(1);
    viewport.setCameraPreset('sheet');
  });
  document.getElementById('checkChallengeBtn')?.addEventListener('click', checkChallenge);
  document.getElementById('hintBtn')?.addEventListener('click', () => {
    state.hintsRevealed++;
    renderSidebar();
  });
  document.getElementById('sbMistakeToggle')?.addEventListener('click', () => {
    state.showMistake = !state.showMistake;
    applyToolbarState();
    renderVisuals();
    renderSidebar();
  });
  sidebarBodyEl.querySelectorAll('[data-stepjump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stopAutoPlay();
      state.drawStep = Number((btn as HTMLElement).dataset.stepjump);
      renderSidebar();
      renderVisuals();
    });
  });

  // Point controls
  bindSlider('ptY', ' mm', (v) => { state.point.y = v; });
  bindSlider('ptZ', ' mm', (v) => { state.point.z = v; });
  sidebarBodyEl.querySelectorAll('[data-quad]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = Number((btn as HTMLElement).dataset.quad);
      const map: Record<number, [number, number]> = { 1: [24, 30], 2: [-24, 30], 3: [-24, -26], 4: [24, -26] };
      [state.point.y, state.point.z] = map[q];
      renderSidebar();
      renderVisuals();
    });
  });

  // Line controls (dragging sliders switches cleanly out of locked solved-line override)
  const clearSolvedLine = () => {
    if (state.activeCustomQuestion?.solvedLine) {
      state.activeCustomQuestion = { ...state.activeCustomQuestion, solvedLine: undefined };
    }
  };
  bindSlider('lnTL', ' mm', (v) => { clearSolvedLine(); state.line.trueLength = v; });
  bindSlider('lnTheta', '°', (v) => {
    clearSolvedLine();
    state.line.thetaDeg = v;
    if (state.line.phiDeg > 90 - v) {
      state.line.phiDeg = 90 - v;
      renderSidebar();
    }
  });
  bindSlider('lnPhi', '°', (v) => { clearSolvedLine(); state.line.phiDeg = v; });
  bindSlider('lnHA', ' mm', (v) => { clearSolvedLine(); state.line.hA = v; });
  bindSlider('lnDA', ' mm', (v) => { clearSolvedLine(); state.line.dA = v; });

  // Solid controls
  sidebarBodyEl.querySelectorAll('[data-solidkind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.solid.kind = (btn as HTMLElement).dataset.solidkind as SolidKind;
      renderSidebar();
      renderVisuals();
    });
  });
  bindSlider('solSides', '', (v) => { state.solid.sides = v; renderSidebar(); });
  document.getElementById('solRect')?.addEventListener('change', (e) => {
    state.solid.rectangular = (e.target as HTMLInputElement).checked;
    renderVisuals();
  });
  bindSlider('solSize', ' mm', (v) => { state.solid.baseSize = v; });
  bindSlider('solHeight', ' mm', (v) => { state.solid.height = v; });
  bindSlider('solBaseAng', '°', (v) => { state.solid.baseAngleDeg = v; });
  bindSlider('solTilt', '°', (v) => { state.solid.tiltDeg = v; });
  bindSlider('solTurn', '°', (v) => { state.solid.turnDeg = v; });

  const bindFlag = (id: string, key: 'showHidden' | 'showDimensions' | 'showProjectors' | 'showLabels' | 'showProfileView' | 'showGrid') => {
    document.getElementById(id)?.addEventListener('change', (e) => {
      state[key] = (e.target as HTMLInputElement).checked;
      applyToolbarState();
      renderVisuals();
    });
  };
  bindFlag('chkHidden', 'showHidden');
  bindFlag('chkDims', 'showDimensions');
  bindFlag('chkProj', 'showProjectors');
  bindFlag('chkLabels', 'showLabels');
  bindFlag('chkProfile', 'showProfileView');
  bindFlag('chkGrid', 'showGrid');

  // Section / Development controls
  sidebarBodyEl.querySelectorAll('[data-seckind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.section.kind = (btn as HTMLElement).dataset.seckind as SolidKind;
      renderSidebar();
      renderVisuals();
    });
  });
  sidebarBodyEl.querySelectorAll('[data-secrest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.section.restingMode = (btn as HTMLElement).dataset.secrest as SectionParams['restingMode'];
      state.section.targetIsoscelesAltitude = undefined;
      renderSidebar();
      renderVisuals();
    });
  });
  sidebarBodyEl.querySelectorAll('[data-cutmode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.section.cutPlaneMode = (btn as HTMLElement).dataset.cutmode as SectionParams['cutPlaneMode'];
      state.section.targetIsoscelesAltitude = undefined;
      renderSidebar();
      renderVisuals();
    });
  });
  bindSlider('secSides', '', (v) => { state.section.sides = v; renderSidebar(); });
  bindSlider('secBaseAng', '°', (v) => { state.section.baseAngleDeg = v; });
  document.getElementById('secOrientPar')?.addEventListener('click', () => {
    state.section.baseAngleDeg = 0;
    renderSidebar();
    renderVisuals();
  });
  document.getElementById('secOrientPerp')?.addEventListener('click', () => {
    state.section.baseAngleDeg = state.section.sides === 6 ? 30 : state.section.sides === 4 ? 45 : 270;
    renderSidebar();
    renderVisuals();
  });
  bindSlider('secSize', ' mm', (v) => { state.section.baseSize = v; });
  bindSlider('secHeight', ' mm', (v) => { state.section.height = v; });
  bindSlider('secCutH', ' mm', (v) => { state.section.cutHeight = v; });
  bindSlider('secCutOff', ' mm', (v) => { state.section.cutPlaneOffset = v; });
  bindSlider('secCutAng', '°', (v) => { state.section.cutAngleDeg = v; });
  bindSlider('secLift', ' mm', (v) => {
    state.cutLiftOffset = v;
    viewport.setCutLift(v);
  });

  // Isometric controls
  document.getElementById('isoShapeSel')?.addEventListener('change', (e) => {
    state.iso.shape = (e.target as HTMLSelectElement).value as IsoShapeKind;
    renderVisuals();
  });
  document.getElementById('isoScaleOn')?.addEventListener('click', () => {
    state.iso.useIsoScale = true;
    renderSidebar();
    renderVisuals();
  });
  document.getElementById('isoScaleOff')?.addEventListener('click', () => {
    state.iso.useIsoScale = false;
    renderSidebar();
    renderVisuals();
  });
  bindSlider('isoSize', ' mm', (v) => { state.iso.size = v; });
  bindSlider('isoHeight', ' mm', (v) => { state.iso.height = v; });
}

let onAppRendered: (() => void) | null = null;

function renderAll(): void {
  renderTopChrome();
  applyToolbarState();
  renderSidebar();
  renderVisuals();
  onAppRendered?.();
}

// Wire static global controls
stagePillsEl.querySelectorAll('.stage-pill').forEach((btn) => {
  btn.addEventListener('click', () => selectStage((btn as HTMLElement).dataset.stage as Stage));
});
mobileTabsEl.querySelectorAll('.mobile-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.mobileTab = (btn as HTMLElement).dataset.tab as MobileTab;
    applyToolbarState();
  });
});
document.querySelectorAll('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const cam = (btn as HTMLElement).dataset.cam as 'iso' | 'front' | 'top' | 'side' | 'sheet';
    if (cam === 'sheet') viewport.setUnfoldProgress(1);
    viewport.setCameraPreset(cam);
  });
});

unfoldSlider.addEventListener('input', () => {
  const p = Number(unfoldSlider.value) / 100;
  state.unfoldProgress = p;
  unfoldVal.textContent = `${Math.round(p * 100)}%`;
  viewport.setUnfoldProgress(p);
});
playUnfoldBtn.addEventListener('click', () => {
  const target = state.unfoldProgress >= 0.95 ? 0 : 1;
  viewport.animateUnfoldTo(target, 2400);
});

document.getElementById('resetBtn')!.addEventListener('click', () => selectLesson(state.lessonId));
document.getElementById('railResetBtn')?.addEventListener('click', () => selectLesson(state.lessonId));
document.getElementById('mobResetBtn')?.addEventListener('click', () => selectLesson(state.lessonId));

const wireChip = (id: string, key: 'showGrid' | 'showHidden' | 'showDimensions' | 'showProjectors' | 'showProfileView' | 'showMistake') => {
  document.getElementById(id)?.addEventListener('click', () => {
    state[key] = !state[key];
    applyToolbarState();
    renderVisuals();
    renderSidebar();
  });
};
wireChip('btnGrid', 'showGrid');
wireChip('btnHidden', 'showHidden');
wireChip('btnDims', 'showDimensions');
wireChip('btnProj', 'showProjectors');
wireChip('btnProfile', 'showProfileView');
wireChip('btnMistake', 'showMistake');
wireChip('headerGridBtn', 'showGrid');
wireChip('headerMistakeBtn', 'showMistake');
wireChip('mobMistakeBtn', 'showMistake');

const exportSvg = () => {
  const svgEl = svgContainerEl.querySelector('svg');
  if (!svgEl) return;
  const blob = new Blob([svgEl.outerHTML], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${state.lessonId}-drawing.svg`;
  a.click();
  URL.revokeObjectURL(url);
};
document.getElementById('btnExport')!.addEventListener('click', exportSvg);
document.getElementById('railExportBtn')?.addEventListener('click', exportSvg);
document.getElementById('mobExportBtn')?.addEventListener('click', exportSvg);

// Custom Question Modal Logic
const cqModal = document.getElementById('customQModal')!;
const cqInput = document.getElementById('cqInput') as HTMLTextAreaElement;
const cqPreview = document.getElementById('cqPreview')!;
const cqApplyBtn = document.getElementById('cqApplyBtn') as HTMLButtonElement;

function showCustomError(message: string): void {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  cqPreview.innerHTML = `
    <div class="cq-preview-head">
      <span class="cq-mode-badge low">Gemini API error</span>
      <span class="cq-conf">Request failed</span>
    </div>
    <div class="cq-warns"><span>• ${esc(message)}</span></div>
  `;
}

function updateCustomPreview(): void {
  cqApplyBtn.disabled = cqInput.value.trim().length === 0;
  cqPreview.innerHTML = '';
}

function openCustomModal(): void {
  cqInput.value = state.customQuestionText || state.activeCustomQuestion?.raw || '';
  updateCustomPreview();
  cqModal.classList.add('open');
  cqModal.setAttribute('aria-hidden', 'false');
  window.setTimeout(() => cqInput.focus(), 60);
}

function closeCustomModal(): void {
  cqModal.classList.remove('open');
  cqModal.setAttribute('aria-hidden', 'true');
}

async function applyCustomQuestion(): Promise<void> {
  const text = cqInput.value.trim();
  if (!text) return;

  cqApplyBtn.disabled = true;
  cqApplyBtn.textContent = 'Analyzing with Gemini…';
  cqPreview.innerHTML = '';

  try {
    const parsed = await analyzeCustomQuestion(text);
    state.customQuestionText = text;
    state.activeCustomQuestion = parsed;
    stopAutoPlay();
    state.lessonId = parsed.lessonId;
    state.drawStep = 1;
    state.stage = 'explore';
    state.showMistake = false;

    if (parsed.pointParams) Object.assign(state.point, parsed.pointParams);
    if (parsed.lineParams) Object.assign(state.line, parsed.lineParams);
    if (parsed.solidParams) {
      // Explicitly reset rectangular mode so switching from a rectangular prism never leaks stale width
      state.solid.rectangular = Boolean(parsed.solidParams.rectangular);
      state.solid.baseWidth = parsed.solidParams.baseWidth;
      Object.assign(state.solid, parsed.solidParams);
    }
    if (parsed.sectionParams) {
      state.section.restingMode = parsed.sectionParams.restingMode ?? 'base_on_hp';
      state.section.cutPlaneMode = parsed.sectionParams.cutPlaneMode ?? 'AIP';
      state.section.cutPlaneOffset = parsed.sectionParams.cutPlaneOffset ?? 0;
      state.section.targetIsoscelesAltitude = parsed.sectionParams.targetIsoscelesAltitude;
      Object.assign(state.section, parsed.sectionParams);
    }
    if (parsed.isoParams) Object.assign(state.iso, parsed.isoParams);

    if (parsed.lessonId === 'm4-iso') {
      viewport.setCameraPreset('iso');
    } else {
      viewport.showOrthoPlanes();
      viewport.setUnfoldProgress(0);
      viewport.setCameraPreset('iso');
    }

    if (window.innerWidth <= 720) state.mobileTab = '3d';
    closeCustomModal();
    renderAll();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini request failed.';
    showCustomError(msg);
  } finally {
    cqApplyBtn.disabled = cqInput.value.trim().length === 0;
    cqApplyBtn.textContent = 'Visualize in 3D & 2D →';
  }
}

document.getElementById('headerCustomBtn')?.addEventListener('click', openCustomModal);
document.getElementById('railCustomBtn')?.addEventListener('click', openCustomModal);
document.getElementById('mobCustomBtn')?.addEventListener('click', openCustomModal);
document.getElementById('cqCloseBtn')?.addEventListener('click', closeCustomModal);
document.getElementById('cqClearBtn')?.addEventListener('click', () => {
  cqInput.value = '';
  state.customQuestionText = '';
  updateCustomPreview();
  cqInput.focus();
});
cqApplyBtn.addEventListener('click', applyCustomQuestion);
cqInput.addEventListener('input', updateCustomPreview);
cqInput.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') applyCustomQuestion();
});
cqModal.addEventListener('click', (e) => {
  if (e.target === cqModal) closeCustomModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && cqModal.classList.contains('open')) closeCustomModal();
});
document.querySelectorAll('[data-sample]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const idx = Number((btn as HTMLElement).dataset.sample);
    const sample = SAMPLE_QUESTIONS[idx];
    if (!sample) return;
    cqInput.value = sample.text;
    state.customQuestionText = sample.text;
    updateCustomPreview();
  });
});

// Study Buddy Interactive Coach
const buddyCard = document.getElementById('buddyCard')!;
const buddyFab = document.getElementById('buddyFab')!;
const buddyBody = document.getElementById('buddyBody')!;
const buddyRole = document.getElementById('buddyRole')!;
const buddyStreak = document.getElementById('buddyStreak')!;
const PYQ_STORAGE_KEY = 'lg_pyq_done';
function loadSolvedPyqs(): string[] {
  try {
    const raw = localStorage.getItem(PYQ_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((s) => typeof s === 'string') : [];
  } catch {
    return [];
  }
}
function saveSolvedPyqs(ids: string[]): void {
  try {
    localStorage.setItem(PYQ_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage errors
  }
}

const buddyState = {
  open: false,
  tab: 'chat' as 'chat' | 'pyq' | 'tips' | 'quiz',
  tipIndex: -1, // -1 = live contextual tip
  quizIndex: 0,
  selectedOption: null as number | null,
  streak: 0,
  lastLesson: '',
  chatMessages: [] as MewMessage[],
  chatBusy: false,
  chatError: '',
  chatDraft: '',
  pyqFilter: 'ALL' as 'ALL' | PyqModule,
  pyqIndex: 0,
  pyqHints: 0,
  pyqShowAns: false,
  pyqSolved: loadSolvedPyqs(),
};

function filteredPyqs(): PyqItem[] {
  return buddyState.pyqFilter === 'ALL'
    ? PYQ_BANK
    : PYQ_BANK.filter((q) => q.module === buddyState.pyqFilter);
}

function currentPyq(): PyqItem {
  const list = filteredPyqs();
  return list[buddyState.pyqIndex % list.length] ?? PYQ_BANK[0];
}

function loadPyqIntoViewport(item: PyqItem): void {
  stopAutoPlay();
  state.lessonId = item.lessonId;
  state.drawStep = 1;
  state.stage = 'explore';
  state.showMistake = false;
  if (item.pointParams) Object.assign(state.point, item.pointParams);
  if (item.lineParams) Object.assign(state.line, item.lineParams);
  if (item.solidParams) {
    state.solid.rectangular = Boolean(item.solidParams.rectangular);
    state.solid.baseWidth = item.solidParams.baseWidth;
    Object.assign(state.solid, item.solidParams);
  }
  if (item.sectionParams) {
    state.section.restingMode = item.sectionParams.restingMode ?? 'base_on_hp';
    state.section.cutPlaneMode = item.sectionParams.cutPlaneMode ?? 'AIP';
    state.section.cutPlaneOffset = item.sectionParams.cutPlaneOffset ?? 0;
    state.section.targetIsoscelesAltitude = item.sectionParams.targetIsoscelesAltitude;
    Object.assign(state.section, item.sectionParams);
  }
  if (item.isoParams) Object.assign(state.iso, item.isoParams);

  if (item.lessonId === 'm4-iso') {
    viewport.setCameraPreset('iso');
  } else {
    viewport.showOrthoPlanes();
    viewport.setUnfoldProgress(0);
    viewport.setCameraPreset('iso');
  }
  if (window.innerWidth <= 720) state.mobileTab = '3d';
  renderAll();
  bounceBuddy();
}

function buildMewContext(): MewContext {
  const lesson = currentLesson();
  const parameters: Record<string, unknown> =
    lesson.mode === 'point'
      ? { ...state.point }
      : lesson.mode === 'line'
        ? { ...state.line }
        : lesson.mode === 'solid'
          ? { ...state.solid }
          : lesson.mode === 'section' || lesson.mode === 'development'
            ? { ...state.section }
            : { ...state.iso };
  return {
    lessonId: state.lessonId,
    lessonTitle: lesson.title,
    module: lesson.module,
    stage: state.stage,
    parameters,
    activeCustomQuestion: state.activeCustomQuestion?.raw ?? null,
  };
}

function formatMewText(raw: string): string {
  const escaped = raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\n/g, '<br>');
}

function currentBuddySpeechText(): string {
  if (buddyState.tab === 'chat') {
    const lastModel = [...buddyState.chatMessages].reverse().find((m) => m.role === 'model');
    if (lastModel) return lastModel.text.replace(/[*`]/g, '').replace(/′/g, ' prime ');
  }
  if (buddyState.tab === 'pyq') {
    const item = currentPyq();
    const latestHint = buddyState.pyqHints > 0 ? ` Hint: ${item.hints[buddyState.pyqHints - 1]}` : '';
    return `${item.question}${latestHint}`.replace(/′/g, ' prime ');
  }
  return currentBuddyTipText().replace(/′/g, ' prime ');
}

function currentBuddyTipText(): string {
  const lesson = BUDDY_CONTENT[state.lessonId];
  if (buddyState.tipIndex >= 0 && lesson && lesson.tips.length > 0) {
    return lesson.tips[buddyState.tipIndex % lesson.tips.length];
  }
  return getLiveBuddyTip({
    lessonId: state.lessonId,
    stage: state.stage,
    solidTiltDeg: state.solid.tiltDeg,
    solidTurnDeg: state.solid.turnDeg,
    pointY: state.point.y,
    pointZ: state.point.z,
    isoUseScale: state.iso.useIsoScale,
    isoShape: state.iso.shape,
    hasCustomQ: Boolean(state.activeCustomQuestion),
  });
}

function bounceBuddy(): void {
  buddyFab.classList.remove('bounce');
  void buddyFab.offsetWidth;
  buddyFab.classList.add('bounce');
}

async function sendMewMessage(textOverride?: string): Promise<void> {
  const inputEl = document.getElementById('buddyChatInput') as HTMLInputElement | null;
  const text = (textOverride ?? inputEl?.value ?? buddyState.chatDraft).trim();
  if (!text || buddyState.chatBusy) return;

  const priorHistory = buddyState.chatMessages.slice(-10);
  buddyState.chatMessages.push({ role: 'user', text });
  buddyState.chatDraft = '';
  buddyState.chatBusy = true;
  buddyState.chatError = '';
  buddyState.tab = 'chat';
  renderBuddy();

  try {
    const res = await askMew(text, priorHistory, buildMewContext());
    buddyState.chatMessages.push({ role: 'model', text: res.reply });
    bounceBuddy();
  } catch (err) {
    buddyState.chatError = err instanceof Error ? err.message : 'Could not reach Mew right now.';
  } finally {
    buddyState.chatBusy = false;
    renderBuddy();
    const nextInput = document.getElementById('buddyChatInput') as HTMLInputElement | null;
    if (nextInput && buddyState.open && buddyState.tab === 'chat') {
      nextInput.focus();
    }
  }
}

function renderBuddy(): void {
  const content = BUDDY_CONTENT[state.lessonId] ?? BUDDY_CONTENT['m2-solids'];
  const lesson = currentLesson();
  if (buddyState.lastLesson !== state.lessonId) {
    buddyState.lastLesson = state.lessonId;
    buddyState.tipIndex = -1;
    buddyState.quizIndex = 0;
    buddyState.selectedOption = null;
  }
  buddyRole.textContent = `${content.name} · AI Study Buddy`;
  buddyStreak.textContent = `🔥 ${buddyState.streak}`;
  document.querySelectorAll('.buddy-tab').forEach((btn) => {
    btn.classList.toggle('active', (btn as HTMLElement).dataset.btab === buddyState.tab);
  });

  if (buddyState.tab === 'chat') {
    const quickPrompts = getMewQuickPrompts(state.lessonId);
    const msgsHtml = buddyState.chatMessages.length > 0
      ? buddyState.chatMessages
          .map((m) => `<div class="buddy-msg ${m.role}">${formatMewText(m.text)}</div>`)
          .join('')
      : `<div class="buddy-msg model">Hey! I'm <strong>Mew</strong> — I can see your <strong>${lesson.title}</strong> view right now. Ask me about formulas, steps, angles, or exam tricks!</div>`;
    const typingHtml = buddyState.chatBusy
      ? `<div class="buddy-msg model typing" aria-label="Mew is thinking"><span></span><span></span><span></span></div>`
      : '';
    const errHtml = buddyState.chatError
      ? `<div class="buddy-chat-err">• ${formatMewText(buddyState.chatError)}</div>`
      : '';

    buddyBody.innerHTML = `
      <div class="buddy-chat-log" id="buddyChatLog">
        ${msgsHtml}
        ${typingHtml}
      </div>
      ${errHtml}
      <div class="buddy-quick-row">
        ${quickPrompts.map((p) => `<button type="button" class="buddy-chip" data-mprompt="${p}" ${buddyState.chatBusy ? 'disabled' : ''}>${p}</button>`).join('')}
        ${buddyState.chatMessages.length > 0 ? `<button type="button" class="buddy-chip ghost" id="buddyClearChatBtn">Clear</button>` : ''}
      </div>
      <form class="buddy-chat-form" id="buddyChatForm">
        <input type="text" id="buddyChatInput" class="buddy-chat-input" placeholder="Ask Mew anything…" maxlength="1500" autocomplete="off" value="${buddyState.chatDraft.replace(/"/g, '&quot;')}" ${buddyState.chatBusy ? 'disabled' : ''} />
        <button type="submit" class="buddy-send-btn" aria-label="Send message" ${buddyState.chatBusy ? 'disabled' : ''}>
          <svg viewBox="0 0 24 24"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/></svg>
        </button>
      </form>
    `;

    const logEl = document.getElementById('buddyChatLog');
    if (logEl) logEl.scrollTop = logEl.scrollHeight;

    const inputEl = document.getElementById('buddyChatInput') as HTMLInputElement | null;
    inputEl?.addEventListener('input', () => {
      buddyState.chatDraft = inputEl.value;
    });
    document.getElementById('buddyChatForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      void sendMewMessage();
    });
    buddyBody.querySelectorAll('[data-mprompt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prompt = (btn as HTMLElement).dataset.mprompt;
        if (prompt) void sendMewMessage(prompt);
      });
    });
    document.getElementById('buddyClearChatBtn')?.addEventListener('click', () => {
      buddyState.chatMessages = [];
      buddyState.chatError = '';
      renderBuddy();
    });
    return;
  }

  if (buddyState.tab === 'pyq') {
    const list = filteredPyqs();
    const idx = buddyState.pyqIndex % list.length;
    const item = list[idx] ?? PYQ_BANK[0];
    const isSolved = buddyState.pyqSolved.includes(item.id);
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const hintsHtml = buddyState.pyqHints > 0
      ? `<ol class="pyq-hints">${item.hints.slice(0, buddyState.pyqHints).map((h) => `<li>${esc(h)}</li>`).join('')}</ol>`
      : '';
    const ansHtml = buddyState.pyqShowAns
      ? `<div class="pyq-answer"><strong>Target check:</strong> ${esc(item.expectedSummary)}</div>`
      : '';

    buddyBody.innerHTML = `
      <div class="pyq-toolbar">
        <div class="pyq-filters">
          ${(['ALL', 'M1', 'M2', 'M3', 'M4'] as const).map((f) => `<button type="button" class="buddy-chip ${buddyState.pyqFilter === f ? 'active' : ''}" data-pfilter="${f}">${f === 'ALL' ? 'All' : f}</button>`).join('')}
        </div>
        <span class="pyq-progress">${buddyState.pyqSolved.length}/${PYQ_BANK.length} done</span>
      </div>
      <div class="pyq-card">
        <div class="pyq-meta">
          <span class="pyq-tag">${esc(item.tag)}</span>
          <span class="pyq-badge">${esc(item.marks)} · ${esc(item.difficulty)}</span>
        </div>
        <p class="pyq-question">${esc(item.question)}</p>
        ${hintsHtml}
        ${ansHtml}
      </div>
      <div class="buddy-actions">
        <button type="button" class="mini-btn primary" id="pyqHintBtn" ${buddyState.pyqHints >= 3 ? 'disabled' : ''}>Hint (${buddyState.pyqHints}/3)</button>
        <button type="button" class="mini-btn" id="pyqAiHintBtn">AI Coach</button>
        <button type="button" class="mini-btn" id="pyqLoadBtn">Visualize</button>
        <button type="button" class="mini-btn" id="pyqAnsBtn">${buddyState.pyqShowAns ? 'Hide Key' : 'Answer'}</button>
      </div>
      <div class="pyq-nav">
        <button type="button" class="buddy-chip ${isSolved ? 'solved' : ''}" id="pyqSolveBtn">${isSolved ? '✓ Solved' : 'Mark Solved'}</button>
        <div class="pyq-nav-right">
          <span class="pyq-count">${idx + 1}/${list.length}</span>
          <button type="button" class="buddy-chip ghost" id="pyqShuffleBtn">Shuffle</button>
          <button type="button" class="buddy-chip" id="pyqNextBtn">Next →</button>
        </div>
      </div>
    `;

    buddyBody.querySelectorAll('[data-pfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        buddyState.pyqFilter = (btn as HTMLElement).dataset.pfilter as 'ALL' | PyqModule;
        buddyState.pyqIndex = 0;
        buddyState.pyqHints = 0;
        buddyState.pyqShowAns = false;
        renderBuddy();
      });
    });
    document.getElementById('pyqHintBtn')?.addEventListener('click', () => {
      buddyState.pyqHints = Math.min(3, buddyState.pyqHints + 1);
      bounceBuddy();
      renderBuddy();
    });
    document.getElementById('pyqAnsBtn')?.addEventListener('click', () => {
      buddyState.pyqShowAns = !buddyState.pyqShowAns;
      renderBuddy();
    });
    document.getElementById('pyqLoadBtn')?.addEventListener('click', () => {
      loadPyqIntoViewport(item);
    });
    document.getElementById('pyqAiHintBtn')?.addEventListener('click', () => {
      const prompt = `Coach me on this ${item.module} exam question WITHOUT giving away the whole final answer at once. Give me a sharp next-step hint (I've already seen ${buddyState.pyqHints}/3 hints): "${item.question}"`;
      void sendMewMessage(prompt);
    });
    document.getElementById('pyqSolveBtn')?.addEventListener('click', () => {
      if (buddyState.pyqSolved.includes(item.id)) {
        buddyState.pyqSolved = buddyState.pyqSolved.filter((id) => id !== item.id);
      } else {
        buddyState.pyqSolved = [...buddyState.pyqSolved, item.id];
        buddyState.streak += 1;
        bounceBuddy();
      }
      saveSolvedPyqs(buddyState.pyqSolved);
      renderBuddy();
    });
    document.getElementById('pyqShuffleBtn')?.addEventListener('click', () => {
      if (list.length > 1) {
        let next = Math.floor(Math.random() * list.length);
        if (next === idx) next = (idx + 1) % list.length;
        buddyState.pyqIndex = next;
      }
      buddyState.pyqHints = 0;
      buddyState.pyqShowAns = false;
      renderBuddy();
    });
    document.getElementById('pyqNextBtn')?.addEventListener('click', () => {
      buddyState.pyqIndex = (idx + 1) % list.length;
      buddyState.pyqHints = 0;
      buddyState.pyqShowAns = false;
      renderBuddy();
    });
    return;
  }

  if (buddyState.tab === 'tips') {
    const tipText = currentBuddyTipText();
    const label = buddyState.tipIndex < 0 ? 'Live tip' : `Tip ${(buddyState.tipIndex % content.tips.length) + 1}/${content.tips.length}`;
    buddyBody.innerHTML = `
      <div class="buddy-bubble">
        <div class="buddy-bubble-tag">${label}</div>
        <p class="buddy-bubble-text">${tipText}</p>
      </div>
      <div class="buddy-actions">
        <button type="button" class="mini-btn primary" id="buddyNextTipBtn">Next Tip →</button>
        <button type="button" class="mini-btn" id="buddyLiveTipBtn">Live Hint</button>
        <button type="button" class="mini-btn" id="buddyAskQBtn">Custom Q</button>
        <button type="button" class="mini-btn" id="buddyWatchBtn">Watch 3D</button>
        <button type="button" class="mini-btn danger ${state.showMistake ? 'active' : ''}" id="buddyMistakeBtn">Mistakes</button>
      </div>
    `;
    document.getElementById('buddyNextTipBtn')?.addEventListener('click', () => {
      buddyState.tipIndex = (buddyState.tipIndex + 1) % content.tips.length;
      bounceBuddy();
      renderBuddy();
    });
    document.getElementById('buddyLiveTipBtn')?.addEventListener('click', () => {
      buddyState.tipIndex = -1;
      renderBuddy();
    });
    document.getElementById('buddyAskQBtn')?.addEventListener('click', () => {
      openCustomModal();
    });
    document.getElementById('buddyWatchBtn')?.addEventListener('click', () => {
      selectStage('watch');
      if (currentLesson().mode === 'isometric') viewport.setCameraPreset('iso');
    });
    document.getElementById('buddyMistakeBtn')?.addEventListener('click', () => {
      state.showMistake = !state.showMistake;
      applyToolbarState();
      renderVisuals();
      renderSidebar();
      renderBuddy();
    });
    return;
  }

  // Pop Quiz tab
  const item = content.quiz[buddyState.quizIndex % content.quiz.length];
  const answered = buddyState.selectedOption !== null;
  const isRight = answered && buddyState.selectedOption === item.correct;
  buddyBody.innerHTML = `
    <div class="buddy-bubble">
      <div class="buddy-bubble-tag">Quick Check · ${buddyState.quizIndex % content.quiz.length + 1}/${content.quiz.length}</div>
      <p class="buddy-bubble-text"><b>${item.q}</b></p>
    </div>
    <div class="buddy-quiz-opts">
      ${item.options.map((opt, idx) => {
        let cls = 'buddy-opt';
        if (answered) {
          if (idx === item.correct) cls += ' correct';
          else if (idx === buddyState.selectedOption) cls += ' wrong';
        }
        return `<button type="button" class="${cls}" data-bopt="${idx}" ${answered ? 'disabled' : ''}>${opt}</button>`;
      }).join('')}
    </div>
    ${answered ? `<div class="buddy-explain ${isRight ? 'ok' : 'no'}"><b>${isRight ? 'Nailed it!' : 'Good try!'}</b> ${item.explain}</div>` : ''}
    ${answered ? `<div class="buddy-actions"><button type="button" class="mini-btn primary" id="buddyNextQuizBtn">Next Question →</button></div>` : ''}
  `;

  buddyBody.querySelectorAll('[data-bopt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number((btn as HTMLElement).dataset.bopt);
      buddyState.selectedOption = idx;
      if (idx === item.correct) {
        buddyState.streak += 1;
        bounceBuddy();
      } else {
        buddyState.streak = 0;
      }
      renderBuddy();
    });
  });
  document.getElementById('buddyNextQuizBtn')?.addEventListener('click', () => {
    buddyState.quizIndex = (buddyState.quizIndex + 1) % content.quiz.length;
    buddyState.selectedOption = null;
    renderBuddy();
  });
}

function toggleBuddy(force?: boolean): void {
  buddyState.open = force !== undefined ? force : !buddyState.open;
  buddyCard.classList.toggle('open', buddyState.open);
  buddyCard.setAttribute('aria-hidden', String(!buddyState.open));
  if (buddyState.open) {
    renderBuddy();
    bounceBuddy();
  }
}

buddyFab.addEventListener('click', () => toggleBuddy());
document.getElementById('buddyCloseBtn')?.addEventListener('click', () => toggleBuddy(false));
document.querySelectorAll('.buddy-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    buddyState.tab = (btn as HTMLElement).dataset.btab as 'chat' | 'pyq' | 'tips' | 'quiz';
    renderBuddy();
  });
});
function pickSharpMaleVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;
  const preferred = [
    /Google US English/i,
    /Microsoft (Andrew|Brian|Guy|Christopher|Mark|David|Ryan)/i,
    /Daniel|Alex|Aaron|Fred|Arthur/i,
    /en[-_](US|GB).*male/i,
    /en[-_](US|GB)/i,
    /^en/i,
  ];
  for (const rx of preferred) {
    const match = voices.find((v) => rx.test(`${v.name} ${v.lang}`));
    if (match) return match;
  }
  return voices[0] ?? null;
}

document.getElementById('buddySpeakBtn')?.addEventListener('click', () => {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(currentBuddySpeechText());
  const voice = pickSharpMaleVoice();
  if (voice) utter.voice = voice;
  // Brisk, confident workshop-mentor cadence
  utter.rate = 1.09;
  utter.pitch = 0.93;
  utter.volume = 1;
  window.speechSynthesis.speak(utter);
});

// Keep Buddy tip synced whenever user navigates lessons or stages
onAppRendered = () => {
  if (buddyState.open) renderBuddy();
};

// Keep responsive tablet/phone panel layout consistent across rotations & resizes
let lastWidthBucket = window.innerWidth <= 720 ? 'phone' : window.innerWidth <= 1060 ? 'tablet' : 'desktop';
window.addEventListener('resize', () => {
  const bucket = window.innerWidth <= 720 ? 'phone' : window.innerWidth <= 1060 ? 'tablet' : 'desktop';
  if (bucket !== lastWidthBucket) {
    lastWidthBucket = bucket;
    if (bucket === 'tablet') state.mobileTab = 'both';
    else if (bucket === 'phone' && state.mobileTab === 'both') state.mobileTab = '3d';
    applyToolbarState();
  }
});

// Support shareable & crawlable deep links (?lesson=m3-sections, etc.)
const bootParams = new URLSearchParams(window.location.search);
const requestedLesson = bootParams.get('lesson');
if (requestedLesson && LESSONS.some((l) => l.id === requestedLesson)) {
  state.lessonId = requestedLesson;
  const initLesson = currentLesson();
  if (initLesson.mode === 'point') Object.assign(state.point, initLesson.defaults);
  else if (initLesson.mode === 'line') Object.assign(state.line, initLesson.defaults);
  else if (initLesson.mode === 'solid') Object.assign(state.solid, initLesson.defaults);
  else if (initLesson.mode === 'section' || initLesson.mode === 'development') Object.assign(state.section, initLesson.defaults);
  else if (initLesson.mode === 'isometric') Object.assign(state.iso, initLesson.defaults);
}

// Theme Toggle (Light / Dark) with localStorage persistence
const THEME_STORAGE_KEY = 'lg_theme';
function getInitialTheme(): 'light' | 'dark' {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}
let currentTheme: 'light' | 'dark' = getInitialTheme();

function applyTheme(theme: 'light' | 'dark', persist = true): void {
  currentTheme = theme;
  document.documentElement.dataset.theme = theme;
  document.getElementById('metaThemeColor')?.setAttribute('content', theme === 'dark' ? '#111412' : '#587162');
  const icon = theme === 'dark' ? SUN_SVG : MOON_SVG;
  const label = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  for (const id of ['headerThemeBtn', 'railThemeBtn', 'mobThemeBtn']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.innerHTML = icon;
    el.setAttribute('title', label);
    el.setAttribute('aria-label', label);
    el.classList.toggle('active', theme === 'dark');
  }
  viewport.setTheme(theme);
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }
}
const toggleTheme = () => applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
document.getElementById('headerThemeBtn')?.addEventListener('click', toggleTheme);
document.getElementById('railThemeBtn')?.addEventListener('click', toggleTheme);
document.getElementById('mobThemeBtn')?.addEventListener('click', toggleTheme);
applyTheme(currentTheme, false);

// Boot directly on requested lesson (or Module 2 Solids default)
const bootStart = performance.now();
renderAll();

// Dismiss loading screen smoothly once first WebGL + SVG frame is painted
const loaderEl = document.getElementById('app-loader');
if (loaderEl) {
  const minVisibleMs = 5000;
  const elapsed = performance.now() - bootStart;
  const waitMs = Math.max(0, minVisibleMs - elapsed);
  requestAnimationFrame(() => {
    window.setTimeout(() => {
      loaderEl.classList.add('is-done');
      window.setTimeout(() => loaderEl.remove(), 500);
    }, waitMs);
  });
}
