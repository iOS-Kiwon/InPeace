export type LiturgyPart = "시작 예식" | "말씀 전례";
export type Posture = "STAND" | "SIT";
export type GestureKind = "SIGN_OF_CROSS" | "BREAST_STRIKE" | "SMALL_CROSSES";
export type Speaker = "사제" | "독서자" | "다 함께";
export type Station = "ENTRANCE" | "ALTAR_FRONT" | "CHAIR" | "AMBO" | "READER_SEAT";
export type Leg = { at: number; to: Station };

export type Scene = {
  name: string;
  part: LiturgyPart;
  speaker: Speaker;
  // 큰따옴표 안은 신자가 소리 내어 따라 하는 말
  subtitle: string;
  seconds: number;
  posture: Posture;
  priest: { legs: Leg[]; sitsAtChair: boolean };
  reader: Leg[];
  gesture: { kind: GestureKind; at: number } | null;
};

// 손이 가는 몸의 자리. 좌우는 캐릭터 자신 기준
export type BodySpot =
  | "REST"
  | "FOREHEAD"
  | "LIPS"
  | "CHEST"
  | "CHEST_OUT"
  | "LEFT_SHOULDER"
  | "RIGHT_SHOULDER"
  | "PRAY"
  | `${"FOREHEAD" | "LIPS" | "CHEST"}_${"UP" | "DOWN" | "LEFT" | "RIGHT"}`;

export type Keyframe = { at: number; spot: BodySpot };

// 시연 카메라가 내 캐릭터 앞으로 오는 동안은 손을 움직이지 않음
export const GESTURE_LEAD_SECONDS = 1;
const GESTURE_TAIL_SECONDS = 0.4;

export const GESTURE_NAMES: Record<GestureKind, string> = {
  SIGN_OF_CROSS: "성호 긋기",
  BREAST_STRIKE: "가슴 치기",
  SMALL_CROSSES: "작은 십자 표시",
};

// 성호: 오른손으로 이마, 가슴, 왼쪽 어깨, 오른쪽 어깨를 짚고 '아멘'에 두 손을 가슴 앞에 모음
// 가슴 치기: 고백 기도의 "제 탓이요"에서 오른손으로 가슴을 세 번
// 작은 십자: 엄지로 이마, 입술, 가슴에 차례로 작은 십자. 세로 획 뒤 가로 획
export const GESTURE_KEYFRAMES: Record<GestureKind, Keyframe[]> = {
  SIGN_OF_CROSS: [
    { at: 0, spot: "REST" },
    { at: 0.5, spot: "FOREHEAD" },
    { at: 0.9, spot: "FOREHEAD" },
    { at: 1.3, spot: "CHEST" },
    { at: 1.6, spot: "CHEST" },
    { at: 2, spot: "LEFT_SHOULDER" },
    { at: 2.3, spot: "LEFT_SHOULDER" },
    { at: 2.7, spot: "RIGHT_SHOULDER" },
    { at: 3, spot: "RIGHT_SHOULDER" },
    { at: 3.45, spot: "PRAY" },
    { at: 4.45, spot: "PRAY" },
    { at: 4.95, spot: "REST" },
  ],
  BREAST_STRIKE: [
    { at: 0, spot: "REST" },
    { at: 0.5, spot: "CHEST_OUT" },
    { at: 0.75, spot: "CHEST" },
    { at: 1.05, spot: "CHEST_OUT" },
    { at: 1.3, spot: "CHEST" },
    { at: 1.6, spot: "CHEST_OUT" },
    { at: 1.85, spot: "CHEST" },
    { at: 2.2, spot: "CHEST" },
    { at: 2.7, spot: "REST" },
  ],
  SMALL_CROSSES: [
    { at: 0, spot: "REST" },
    { at: 0.45, spot: "FOREHEAD_UP" },
    { at: 0.65, spot: "FOREHEAD_DOWN" },
    { at: 0.75, spot: "FOREHEAD_LEFT" },
    { at: 0.95, spot: "FOREHEAD_RIGHT" },
    { at: 1.3, spot: "LIPS_UP" },
    { at: 1.45, spot: "LIPS_DOWN" },
    { at: 1.55, spot: "LIPS_LEFT" },
    { at: 1.75, spot: "LIPS_RIGHT" },
    { at: 2.1, spot: "CHEST_UP" },
    { at: 2.3, spot: "CHEST_DOWN" },
    { at: 2.4, spot: "CHEST_LEFT" },
    { at: 2.6, spot: "CHEST_RIGHT" },
    { at: 2.8, spot: "CHEST_RIGHT" },
    { at: 3.3, spot: "REST" },
  ],
};

export function gestureSeconds(kind: GestureKind): number {
  const frames = GESTURE_KEYFRAMES[kind];
  return GESTURE_LEAD_SECONDS + frames[frames.length - 1].at + GESTURE_TAIL_SECONDS;
}

export function handAt(
  kind: GestureKind,
  motionSeconds: number,
): { from: BodySpot; to: BodySpot; blend: number } {
  const frames = GESTURE_KEYFRAMES[kind];
  if (motionSeconds <= 0) return { from: "REST", to: "REST", blend: 0 };
  for (let i = 1; i < frames.length; i++) {
    const next = frames[i];
    if (motionSeconds < next.at) {
      const previous = frames[i - 1];
      return {
        from: previous.spot,
        to: next.spot,
        blend: (motionSeconds - previous.at) / (next.at - previous.at),
      };
    }
  }
  return { from: "REST", to: "REST", blend: 0 };
}

export type SubtitlePiece = { text: string; spoken: boolean };

export function subtitlePieces(subtitle: string): SubtitlePiece[] {
  return subtitle
    .split('"')
    .map((text, index) => ({ text, spoken: index % 2 === 1 }))
    .filter((piece) => piece.text.length > 0);
}

// 교육용 요약 장면. 실제 전례문을 옮기지 않고 상황만 설명함
export const SCENES: Scene[] = [
  {
    name: "입당",
    speaker: "사제",
    part: "시작 예식",
    subtitle: "신자들이 일어서고, 사제가 중앙 통로로 걸어 들어와요",
    seconds: 12,
    posture: "STAND",
    priest: { legs: [{ at: 0.5, to: "ALTAR_FRONT" }], sitsAtChair: false },
    reader: [],
    gesture: null,
  },
  {
    name: "성호와 인사",
    speaker: "사제",
    part: "시작 예식",
    subtitle: "사제와 함께 성호를 그어요. 성부와 성자와 성령의 이름으로",
    seconds: 9,
    posture: "STAND",
    priest: { legs: [{ at: 0, to: "CHAIR" }], sitsAtChair: false },
    reader: [],
    gesture: { kind: "SIGN_OF_CROSS", at: 3 },
  },
  {
    name: "참회 예식",
    speaker: "다 함께",
    part: "시작 예식",
    subtitle: "고백 기도를 바치며 \"제 탓이요\" 할 때 가슴을 세 번 쳐요",
    seconds: 9,
    posture: "STAND",
    priest: { legs: [], sitsAtChair: false },
    reader: [],
    gesture: { kind: "BREAST_STRIKE", at: 3 },
  },
  {
    name: "자비송·대영광송·본기도",
    speaker: "사제",
    part: "시작 예식",
    subtitle: "주님의 자비를 청하고 하느님을 찬미한 뒤, 사제가 본기도를 바쳐요",
    seconds: 8,
    posture: "STAND",
    priest: { legs: [], sitsAtChair: false },
    reader: [],
    gesture: null,
  },
  {
    name: "독서·화답송",
    speaker: "독서자",
    part: "말씀 전례",
    subtitle: "모두 앉아요. 독서자가 독서대에서 성경 말씀을 읽고, 시편으로 화답해요",
    seconds: 13,
    posture: "SIT",
    priest: { legs: [], sitsAtChair: true },
    reader: [
      { at: 1, to: "AMBO" },
      { at: 11, to: "READER_SEAT" },
    ],
    gesture: null,
  },
  {
    name: "복음 선포",
    speaker: "사제",
    part: "말씀 전례",
    subtitle: "복음 환호송과 함께 일어서요. 복음을 시작할 때 이마·입술·가슴에 작은 십자를 그어요",
    seconds: 12,
    posture: "STAND",
    priest: { legs: [{ at: 0.8, to: "AMBO" }], sitsAtChair: false },
    reader: [],
    gesture: { kind: "SMALL_CROSSES", at: 7 },
  },
  {
    name: "강론",
    speaker: "사제",
    part: "말씀 전례",
    subtitle: "모두 앉아요. 사제가 오늘 말씀의 뜻을 풀어 설명해요",
    seconds: 8,
    posture: "SIT",
    priest: { legs: [], sitsAtChair: false },
    reader: [],
    gesture: null,
  },
  {
    name: "신앙 고백·보편 지향 기도",
    speaker: "다 함께",
    part: "말씀 전례",
    subtitle: "일어서서 함께 신앙을 고백하고, 교회와 세상과 이웃을 위해 기도해요",
    seconds: 9,
    posture: "STAND",
    priest: { legs: [{ at: 0.5, to: "CHAIR" }], sitsAtChair: false },
    reader: [],
    gesture: null,
  },
];

export const MASS_END_NOTICE = "여기까지가 말씀 전례입니다";
