import { scenes } from "./scenes.js";

const byId = (id) => document.getElementById(id);
const sign = byId("sign");
const instrument = document.querySelector(".instrument");
const approvals = [
  {
    state: "held",
    title: "Awaiting approval",
    detail: "The stand-in has received no payment.",
    mark: "Ⅱ",
    action: "Sign as Alice",
  },
  {
    state: "allowed",
    title: "Payment allowed",
    detail: "The stand-in accepted one payment (201).",
    mark: "✓",
    action: "Reuse the approval",
  },
  {
    state: "replayed",
    title: "Repeat payment blocked",
    detail: "The stand-in received no second payment.",
    mark: "×",
    action: "Reset payment",
  },
];
// On narrow screens keep the action next to its outcome as the reader signs.
const compact = window.matchMedia("(max-width: 720px)");
const heroActions = document.querySelector(".hero-actions");
function placeApprovalButton() {
  if (compact.matches) instrument.append(sign);
  else heroActions.prepend(sign);
}
placeApprovalButton();
compact.addEventListener("change", placeApprovalButton);
let approvalStep = 0;
sign.hidden = false;
sign.addEventListener("click", () => {
  approvalStep = (approvalStep + 1) % approvals.length;
  const step = approvals[approvalStep];
  instrument.dataset.state = step.state;
  byId("decision-mark").textContent = step.mark;
  byId("decision-title").textContent = step.title;
  byId("decision-detail").textContent = step.detail;
  sign.textContent = step.action;
});

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

const list = byId("scene-list");
const picker = byId("scene-picker");
const sceneHash = (id) => `#scene-${id}`;
const pad = (n) => String(n).padStart(2, "0");
const links = scenes.map((scene, index) => {
  const link = element("a");
  link.href = sceneHash(scene.id);
  const number = element("span", pad(index + 1), "scene-index");
  number.setAttribute("aria-hidden", "true");
  link.append(number, element("span", scene.title));
  link.addEventListener("click", (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    selectScene(index);
  });
  list.append(link);
  picker.add(new Option(`${pad(index + 1)} · ${scene.title}`, scene.id));
  return link;
});

let currentScene = 0;
function showScene(index) {
  currentScene = index;
  const scene = scenes[index];
  byId("scene-number").textContent =
    `Scene ${pad(index + 1)} / ${pad(scenes.length)}`;
  byId("scene-group").textContent = scene.group;
  byId("scene-title").textContent = scene.title;
  byId("scene-intro").textContent = scene.intro;
  const entries = scene.entries.map((entry) => {
    const row = element("li", "", "entry");
    const heading = element("div", "", "entry-head");
    const verdict = element("span", entry.decision, "verdict");
    verdict.dataset.tone = entry.tone;
    heading.append(element("h4", entry.action), verdict);
    const upstream = element("span", "", "upstream");
    upstream.append(element("b", "Ramp stand-in · "), entry.upstream);
    row.append(heading, element("p", entry.detail), upstream);
    return row;
  });
  byId("entries").replaceChildren(...entries);
  links.forEach((link, n) => {
    if (n === index) link.setAttribute("aria-current", "step");
    else link.removeAttribute("aria-current");
  });
  picker.value = scene.id;
  byId("previous").disabled = index === 0;
  byId("next").disabled = index === scenes.length - 1;
}

function selectScene(index) {
  const hash = sceneHash(scenes[index].id);
  if (location.hash !== hash) history.pushState({ scene: index }, "", hash);
  showScene(index);
  const title = byId("scene-title");
  title.focus({ preventScroll: true });
  if (title.getBoundingClientRect().top < 0) {
    byId("explorer").scrollIntoView({ block: "start" });
  }
}

function readLocation() {
  const index = scenes.findIndex((s) => sceneHash(s.id) === location.hash);
  if (index >= 0) {
    showScene(index);
    byId("explorer").scrollIntoView({ block: "start" });
  } else if (Number.isInteger(history.state?.scene)) {
    showScene(history.state.scene);
  } else {
    history.replaceState({ scene: currentScene }, "");
  }
}

picker.addEventListener("change", () => selectScene(picker.selectedIndex));
byId("previous").addEventListener("click", () => selectScene(currentScene - 1));
byId("next").addEventListener("click", () => selectScene(currentScene + 1));
byId("explorer").hidden = false;
showScene(0);
readLocation();
window.addEventListener("hashchange", readLocation);

// Fine engraved curves echo the printed payment slip. The drawing is decorative.
const canvas = instrument.querySelector("canvas");
function drawEngraving() {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(ratio, ratio);
  ctx.lineWidth = 0.7;
  for (const [x, y, scale, direction] of [
    [-0.07, 0.77, 0.7, 1],
    [1.05, 0.16, 0.64, -1],
  ]) {
    ctx.save();
    ctx.translate(x * width, y * height);
    ctx.rotate(0.36 * direction);
    ctx.scale(1, 0.74);
    ctx.strokeStyle = "rgba(171, 204, 163, .33)";
    for (let ring = 0; ring < 55; ring++) {
      ctx.beginPath();
      for (let point = 0; point <= 540; point++) {
        const angle = (point * Math.PI) / 270;
        const radius =
          scale *
          width *
          (0.17 +
            ring * 0.007 +
            0.045 * Math.cos(9 * angle + ring * 0.063) +
            0.025 * Math.sin(3 * angle));
        const px = Math.cos(angle) * radius;
        const py = Math.sin(angle) * radius;
        if (point === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}
new ResizeObserver(drawEngraving).observe(canvas);
