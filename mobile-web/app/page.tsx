"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronLeft, ChevronRight, Footprints, Gamepad2, Info, Play, RotateCcw, Sparkles } from "lucide-react";

type Phase = "welcome" | "yard" | "church" | "seated" | "mass" | "complete";
type Direction = "up" | "down" | "left" | "right";
type Position = { x: number; y: number };

const massSteps = [
  { title: "입당", eyebrow: "미사가 시작됩니다", narration: "입당 성가가 울리고, 사제와 봉사자들이 제대를 향해 들어옵니다.", prompt: "이때 우리는 어떻게 참여하면 좋을까요?", correct: "일어서기", choices: ["일어서기", "앉아서 기다리기", "바로 나가기"], guide: "입당 때에는 보통 일어서서 미사에 함께 참여합니다.", demo: "캐릭터가 자리에서 천천히 일어섭니다." },
  { title: "성호경과 인사", eyebrow: "함께 미사를 시작해요", narration: "사제의 인사와 함께, 하느님 안에서 미사를 시작하는 시간입니다.", prompt: "어떤 동작으로 미사를 시작할까요?", correct: "성호 긋기", choices: ["성호 긋기", "고개만 숙이기", "앉기"], guide: "성호경은 이마, 가슴, 왼쪽 어깨, 오른쪽 어깨의 순서로 긋습니다.", demo: "캐릭터가 성호를 천천히 긋는 모습을 보여 줍니다." },
  { title: "참회 예식", eyebrow: "마음을 돌아보는 시간", narration: "잠시 마음을 돌아보며 하느님의 자비를 청합니다.", prompt: "‘저의 큰 탓이옵니다’라는 기도 부분에서는 무엇을 할까요?", correct: "가슴 치기", choices: ["가슴 치기", "큰 성호 긋기", "앉기"], guide: "고백 기도를 사용하는 양식에서는 이 부분에 가슴을 칩니다.", demo: "캐릭터가 가슴에 손을 얹고 조심스럽게 동작을 보여 줍니다." },
];

const start: Record<"yard" | "church", Position> = { yard: { x: 50, y: 81 }, church: { x: 50, y: 84 } };

export default function Home() {
  const [phase, setPhase] = useState<Phase>("welcome");
  const [position, setPosition] = useState<Position>(start.yard);
  const [message, setMessage] = useState("성당을 향해 걸어가 보세요.");
  const [guideOpen, setGuideOpen] = useState(false);
  const [massIndex, setMassIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const step = massSteps[massIndex];
  const atSeat = phase === "church" && Math.abs(position.x - 50) < 12 && position.y > 39 && position.y < 62;

  useEffect(() => {
    if (phase === "church") { setPosition(start.church); setMessage("미사 시작 전입니다. 자리로 이동하여 자리에 앉으세요."); }
  }, [phase]);

  useEffect(() => {
    if (phase !== "yard" && phase !== "church") return;
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const keys: Record<string, Direction> = { arrowup: "up", w: "up", arrowdown: "down", s: "down", arrowleft: "left", a: "left", arrowright: "right", d: "right" };
      if (keys[key]) { event.preventDefault(); move(keys[key], event.shiftKey); }
      if (key === "e" && atSeat) { event.preventDefault(); setPhase("seated"); }
      if (event.key === "Shift" && phase === "church") setMessage("성당 안에서는 뛰지 않아요. 천천히 걸어가요.");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, atSeat]);

  function begin() { setPosition(start.yard); setMessage("성당을 향해 걸어가 보세요. Shift를 누르면 달릴 수 있어요."); setPhase("yard"); }
  function move(direction: Direction, wantsToRun = false) {
    if (phase !== "yard" && phase !== "church") return;
    const speed = phase === "yard" && wantsToRun ? 7 : 3.5;
    if (phase === "church" && wantsToRun) setMessage("성당 안에서는 뛰지 않아요. 천천히 걸어가요.");
    const delta: Record<Direction, Position> = { up: { x: 0, y: -speed }, down: { x: 0, y: speed }, left: { x: -speed, y: 0 }, right: { x: speed, y: 0 } };
    setPosition((current) => {
      const next = { x: Math.max(8, Math.min(92, current.x + delta[direction].x)), y: Math.max(9, Math.min(91, current.y + delta[direction].y)) };
      if (phase === "yard" && next.y < 24 && next.x > 39 && next.x < 61) setPhase("church");
      return next;
    });
  }
  function choose(choice: string) { if (!selected) { setSelected(choice); if (choice === step.correct) setScore((value) => value + 1); } }
  function next() { if (!selected) return; if (massIndex === massSteps.length - 1) setPhase("complete"); else { setMassIndex((value) => value + 1); setSelected(null); } }
  function restart() { setMassIndex(0); setSelected(null); setScore(0); begin(); }

  if (phase === "welcome") return <main className="app-shell welcome-shell"><div className="sun-glow" /><section className="welcome-card"><p className="brand"><Sparkles size={14} /> InPeace</p><WelcomeScene /><p className="eyebrow">처음 만나는 미사</p><h1>성당으로<br />천천히 걸어가 볼까요?</h1><p className="welcome-copy">직접 걸어 들어가 자리에 앉고, 미사의 흐름을 내 속도로 경험해 보세요.</p><button className="primary-button" onClick={begin}><Play size={18} fill="currentColor" /> 성당 마당에서 시작하기</button><button className="text-button" onClick={() => setGuideOpen(true)}>체험 방식 알아보기</button></section>{guideOpen && <Guide onClose={() => setGuideOpen(false)} />}</main>;

  if (phase === "seated") return <main className="app-shell seated-shell"><section className="seated-card"><div className="seat-illustration"><span /><i /></div><p className="eyebrow">자리에 앉았습니다</p><h1>미사를<br />함께 시작해요</h1><p>이제 자유 이동은 잠시 멈추고, 신자석에서 미사의 흐름을 경험합니다.</p><button className="primary-button" onClick={() => setPhase("mass")}><Play size={18} fill="currentColor" /> 미사 체험 시작</button></section></main>;

  if (phase === "complete") return <main className="app-shell completion-shell"><section className="completion-card"><div className="completion-icon"><Sparkles size={28} /></div><p className="eyebrow">첫 체험을 마쳤어요</p><h1>미사의 시작을<br />함께 걸었습니다</h1><p>익힌 동작 <strong>{score}개</strong> · 총 {massSteps.length}개</p><p className="completion-note">정답 수는 평가가 아니라, 오늘 익힌 예절을 다시 돌아보기 위한 기록이에요.</p><button className="primary-button" onClick={restart}><RotateCcw size={18} /> 성당 마당으로 돌아가기</button></section></main>;

  if (phase === "mass") {
    const correct = selected === step.correct;
    return <main className="app-shell mass-shell"><header className="topbar"><button className="icon-button" aria-label="성당으로 나가기" onClick={() => setPhase("church")}><ChevronLeft size={24} /></button><div className="progress-wrap"><span>미사 체험 · {massIndex + 1} / {massSteps.length}</span><div className="progress-track"><i style={{ width: `${((massIndex + 1) / massSteps.length) * 100}%` }} /></div></div><button className="icon-button" aria-label="체험 안내" onClick={() => setGuideOpen(true)}><Info size={20} /></button></header><MassScene /><section className="lesson-card"><p className="eyebrow">{step.eyebrow}</p><h1>{step.title}</h1><p className="narration">{step.narration}</p><p className="prompt">{step.prompt}</p><div className="choices" role="radiogroup" aria-label="행동 선택">{step.choices.map((choice) => { const state = selected ? (choice === step.correct ? "correct" : choice === selected ? "incorrect" : "muted") : ""; return <button key={choice} className={`choice ${state}`} onClick={() => choose(choice)} aria-pressed={selected === choice}><span>{selected && choice === step.correct ? "✓" : ""}</span>{choice}</button>; })}</div>{selected && <div className={`demonstration ${correct ? "good" : "correction"}`} aria-live="polite"><div className="gesture-person"><i /><b /></div><div><strong>{correct ? "잘했어요" : "이 순간에는 이렇게 해요"}</strong><p>{correct ? step.demo : step.guide}</p><small>3인칭 동작 시연 · {step.correct}</small></div></div>}<button className="next-button" onClick={next} disabled={!selected}>{massIndex === massSteps.length - 1 ? "첫 체험 마치기" : "다음 순서로"}<ChevronRight size={19} /></button></section>{guideOpen && <Guide onClose={() => setGuideOpen(false)} />}</main>;
  }

  const inside = phase === "church";
  return <main className={`app-shell exploration-shell ${inside ? "inside" : "outside"}`}><header className="topbar"><button className="icon-button" aria-label="처음 화면으로" onClick={() => setPhase("welcome")}><ChevronLeft size={24} /></button><div className="place-label"><strong>{inside ? "성당 내부" : "성당 앞마당"}</strong><small>{inside ? "걸어서 자리를 찾아보세요" : "자유롭게 둘러볼 수 있어요"}</small></div><button className="icon-button" aria-label="체험 안내" onClick={() => setGuideOpen(true)}><Info size={20} /></button></header><section className="game-stage" aria-label={inside ? "성당 내부 탐험" : "성당 앞마당 탐험"}>{inside ? <ChurchScene /> : <YardScene />}<div className={`avatar ${inside ? "avatar-inside" : ""}`} style={{ left: `${position.x}%`, top: `${position.y}%` }}><span /><b /><i /></div>{atSeat && <button className="seat-action" onClick={() => setPhase("seated")}><span>E</span> 앉기</button>}<div className="stage-hint"><Footprints size={14} /> {atSeat ? "E 키를 누르거나 버튼을 눌러 앉기" : inside ? message : "성당 문으로 다가가면 안으로 들어갈 수 있어요."}</div></section><section className="control-panel"><div className="control-copy"><Gamepad2 size={18} /><div><strong>{inside ? "성당 안에서는 천천히" : "직접 걸어가 보세요"}</strong><small>{inside ? "Shift를 눌러도 걷기만 할 수 있어요." : "WASD · 방향키 · 아래 버튼으로 이동"}</small></div></div><div className="dpad"><button onClick={() => move("up")} aria-label="위로 이동"><ArrowUp size={18} /></button><button onClick={() => move("left")} aria-label="왼쪽으로 이동"><ArrowLeft size={18} /></button><button onClick={() => move("down")} aria-label="아래로 이동"><ArrowDown size={18} /></button><button onClick={() => move("right")} aria-label="오른쪽으로 이동"><ArrowRight size={18} /></button></div></section>{guideOpen && <Guide onClose={() => setGuideOpen(false)} />}</main>;
}

function WelcomeScene() { return <div className="welcome-scene" aria-hidden="true"><div className="cloud a" /><div className="cloud b" /><div className="welcome-church"><i /><b /><span /></div><div className="tree left" /><div className="tree right" /><div className="welcome-path" /><div className="tiny-character"><i /></div></div>; }
function YardScene() { return <div className="yard-scene" aria-hidden="true"><div className="cloud a" /><div className="cloud b" /><div className="yard-church"><i /><b /><span /><strong>✦</strong></div><div className="tree one" /><div className="tree two" /><div className="tree three" /><div className="yard-path" /><div className="flowers f1" /><div className="flowers f2" /></div>; }
function ChurchScene() { return <div className="church-scene" aria-hidden="true"><div className="ceiling" /><div className="window one" /><div className="window two" /><div className="altar">✦</div><div className="steps" /><div className="pews p1"><i /><i /></div><div className="pews p2"><i /><i /></div><div className="pews p3"><i /><i /></div><div className="seat-zone" /></div>; }
function MassScene() { return <section className="mass-view" aria-label="신자석에서 바라본 제대"><div className="mass-window left" /><div className="mass-window right" /><div className="mass-altar">✦</div><div className="mass-aisle" /><div className="mass-pews"><i /><i /></div><p><span /> 1인칭 시점 · 신자석</p></section>; }
function Guide({ onClose }: { onClose: () => void }) { return <div className="guide-backdrop" role="dialog" aria-modal="true" aria-label="체험 안내"><section className="guide-sheet"><div className="sheet-handle" /><p className="eyebrow">InPeace 체험 안내</p><h2>정답보다 흐름을<br />느껴 보세요</h2><ul><li><span>1</span> 성당 앞마당에서는 직접 걸어 다닐 수 있어요.</li><li><span>2</span> 성당 안에서는 천천히 걸으며 자리를 찾아요.</li><li><span>3</span> 미사 중 실수해도 올바른 동작을 보고 계속할 수 있어요.</li></ul><button className="primary-button" onClick={onClose}>알겠어요</button></section></div>; }
