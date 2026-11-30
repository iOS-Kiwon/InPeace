export type Triple = [number, number, number];
export type Ellipsoid = { center: Triple; radius: Triple };

export type HairStyle = "CROP" | "BOB" | "BUN";

// 둥근 캐릭터의 모양 숫자(m). 선 자세의 발 가운데 기준, 앞쪽 +z, 캐릭터의 오른쪽 -x. 좌우 짝은 왼쪽(+x) 값
export const TOY_BODY = {
  head: { center: [0, 0.925, 0], radius: [0.262, 0.255, 0.25] } as Ellipsoid,
  // 머리 아래 끝. 목 없이 몸통 위에 얹힘
  neck: [0, 0.68, 0] as Triple,
  torso: { center: [0, 0.5, 0], radius: [0.21, 0.21, 0.185] } as Ellipsoid,
  hips: { center: [0, 0.38, 0], radius: [0.195, 0.1, 0.165] } as Ellipsoid,
  leg: { hip: [0.085, 0.36, 0] as Triple, thigh: 0.15, shin: 0.14, radius: 0.066 },
  shoe: { radius: [0.072, 0.048, 0.1] as Triple, forward: 0.03 },
  arm: {
    // 몸통 겉면 안쪽. 어깨 공이 몸통 윤곽 밖으로 따로 튀어나오지 않음
    shoulder: [0.135, 0.61, 0] as Triple,
    // 손을 머리까지 올릴 때 어깨를 이만큼 으쓱해 팔이 짧은 몸으로도 이마에 닿게 함
    raisedShoulder: [0.17, 0.71, 0.14] as Triple,
    upper: 0.26,
    fore: 0.2,
    upperRadius: 0.054,
    foreRadius: 0.05,
  },
  // 손은 공 하나. 가운데는 아래팔 끝에서 offset만큼 더 나감
  hand: { radius: 0.052, offset: 0.06 },
  face: {
    eye: { x: 0.085, y: 0.89, radius: [0.026, 0.034, 0.014] as Triple },
    mouth: { y: 0.815, radius: [0.03, 0.012, 0.01] as Triple },
    cheek: { x: 0.15, y: 0.845, radius: [0.042, 0.026, 0.012] as Triple },
  },
};

// 머리카락은 머리 겉면에서 thickness만큼 뜬 껍데기. tilt는 앞머리 끝이 머리 가운데에서 올라간 각도(rad)
export const HAIR = {
  thickness: 0.02,
  styles: {
    CROP: { tilt: 0.42, backDown: 0, puff: 0, bun: null },
    BOB: { tilt: 0.4, backDown: 0.62, puff: 0.012, bun: null },
    BUN: { tilt: 0.44, backDown: 0, puff: 0, bun: { at: [0, 1.085, -0.215] as Triple, radius: 0.075 } },
  } satisfies Record<
    HairStyle,
    { tilt: number; backDown: number; puff: number; bun: { at: Triple; radius: number } | null }
  >,
};

export const HAIR_STYLES = Object.keys(HAIR.styles) as HairStyle[];
