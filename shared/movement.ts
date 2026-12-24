// Контроллер персонажа. Один и тот же код крутится на сервере (истина) и на клиенте (предсказание).
import type RAPIER from '@dimforge/rapier3d-compat';
import { BTN, CAP_H, CAP_R, DT, GROUP, type Mods } from './types.ts';

export interface MoveInput { seq: number; mx: number; mz: number; yaw: number; pitch: number; btn: number }
export interface CharState {
  ground: boolean; coyote: number; jumpBuf: number; dive: number; diveCd: number; prev: number; airT: number;
  /** handle коллайдера под ногами или -1 */
  gh: number;
}
export const newCharState = (): CharState => ({ ground: false, coyote: 0, jumpBuf: 0, dive: 0, diveCd: 0, prev: 0, airT: 0, gh: -1 });

export const SPEED = 7;
export const JUMP = 9.2;

let footBall: RAPIER.Ball | null = null;
const DOWN = { x: 0, y: -1, z: 0 };
const QI = { x: 0, y: 0, z: 0, w: 1 };

export function makeCharBody(R: typeof RAPIER, world: RAPIER.World, x: number, y: number, z: number) {
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y, z).lockRotations().setCcdEnabled(true).setCanSleep(false));
  const col = world.createCollider(
    R.ColliderDesc.capsule(CAP_H, CAP_R).setMass(10).setFriction(0).setRestitution(0.05)
      .setFrictionCombineRule(R.CoefficientCombineRule.Min).setCollisionGroups(GROUP.PLAYER), body);
  return { body, col };
}

/** speed — множитель скорости, приходит с сервера (груз, баффы). */
export function stepChar(
  R: typeof RAPIER, world: RAPIER.World, body: RAPIER.RigidBody, st: CharState, inp: MoveInput, mods: Mods, speed: number,
): { jumped: boolean; dived: boolean; landed: number } {
  footBall ??= new R.Ball(CAP_R * 0.82);
  const p = body.translation(), v = body.linvel();
  const out = { jumped: false, dived: false, landed: 0 };
  const pressed = inp.btn & ~st.prev;
  st.prev = inp.btn;

  const reach = CAP_H + CAP_R - CAP_R * 0.82 + 0.1;
  const hit = v.y < 7 ? world.castShape(p, QI, DOWN, footBall, 0, reach, true, R.QueryFilterFlags.EXCLUDE_SENSORS, GROUP.PLAYER, undefined, body) : null;
  let gvx = 0, gvy = 0, gvz = 0, ny = 1, nx = 0, nz = 0, fr = 1;
  const was = st.ground;
  st.ground = false;
  st.gh = -1;
  if (hit) {
    // нормаль к поверхности направлена от неё к персонажу
    nx = hit.normal1.x; ny = hit.normal1.y; nz = hit.normal1.z;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    if (ny > 0.6 || hit.time_of_impact < 0.01) {
      st.ground = true;
      st.gh = hit.collider.handle;
      if (ny < 0.6) { nx = nz = 0; ny = 1; }
      const gb = hit.collider.parent();
      if (gb && !gb.isFixed()) { const gv = gb.linvel(); gvx = gv.x; gvy = gv.y; gvz = gv.z; }
      if (gb?.isKinematic()) {
        // вклад вращения платформы
        const w = gb.angvel(), c = gb.translation();
        gvx += w.y * (p.z - c.z); gvz += -w.y * (p.x - c.x);
      }
      fr = hit.collider.friction() < 0.1 || mods.ice ? 0.09 : 1;
    }
  }
  if (st.ground && !was) out.landed = Math.max(0, -v.y);
  st.airT = st.ground ? 0 : st.airT + DT;
  st.coyote = st.ground ? 0.1 : st.coyote - DT;
  st.jumpBuf = pressed & BTN.JUMP ? 0.12 : st.jumpBuf - DT;
  if (mods.legs && st.ground && !was) st.jumpBuf = 0.1; // пружинные ноги прыгают сами
  st.diveCd -= DT;

  let mx = inp.mx, mz = inp.mz;
  const l = Math.hypot(mx, mz);
  if (l > 1) { mx /= l; mz /= l; }
  let vx = v.x, vy = v.y, vz = v.z;

  if (st.dive > 0) {
    st.dive -= DT;
    // подкат: почти без контроля, трение по земле
    if (st.ground && fr === 1) { vx *= 0.965; vz *= 0.965; }
  } else {
    const max = SPEED * speed;
    // боковая гравитация (наклон карты, сквозняк) сносит даже стоящего
    const drift = speed > 0 ? 0.42 : 0;
    const tx = mx * max + gvx + mods.g[0] * drift, tz = mz * max + gvz + mods.g[2] * drift;
    let acc = (st.ground ? 62 * fr : 22) * DT;
    const dx = tx - vx, dz = tz - vz, d = Math.hypot(dx, dz);
    // в воздухе не гасим набранный разгон, если игрок не рулит
    if (!st.ground && l < 0.1) acc *= 0.12;
    if (d > acc) { vx += (dx / d) * acc; vz += (dz / d) * acc; } else { vx = tx; vz = tz; }
  }
  if (st.ground && st.jumpBuf <= 0 && vy < 6) {
    // прилипание к склону, чтобы не подпрыгивать на спуске
    const slope = -(nx * (vx - gvx) + nz * (vz - gvz)) / ny;
    if (hit!.time_of_impact > 0.02 || ny < 0.99 || gvy !== 0) vy = slope + gvy - (hit!.time_of_impact > reach - 0.09 ? 0.6 : 0);
  }
  if (st.jumpBuf > 0 && st.coyote > 0 && st.dive <= 0) {
    vy = Math.max(0, gvy) + JUMP * (mods.legs ? 1.5 : 1) * (speed < 0.8 ? 0.9 : 1);
    st.jumpBuf = 0; st.coyote = 0; st.ground = false; out.jumped = true;
  }
  if (pressed & BTN.DIVE && st.diveCd <= 0 && st.dive <= 0) {
    const fx = l > 0.1 ? mx / Math.max(l, 1e-3) : -Math.sin(inp.yaw), fz = l > 0.1 ? mz / Math.max(l, 1e-3) : -Math.cos(inp.yaw);
    const n = Math.hypot(fx, fz) || 1;
    vx = (fx / n) * 11.5; vz = (fz / n) * 11.5; vy = Math.max(vy, 4.2);
    st.dive = 0.62; st.diveCd = 1.5; st.ground = false; out.dived = true;
  }
  body.setLinvel({ x: vx, y: vy, z: vz }, true);
  return out;
}
