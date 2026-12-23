const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const fighter = (x, facing) => ({
  x, y: 0, vy: 0, facing, hp: 100, attack: 0, attackType: 0,
  hit: 0, walk: 0, moving: false, hitThisAttack: false
});
export class Match {
  constructor() { this.mode = 'cpu'; this.reset(); }
  reset() {
    this.players = [fighter(-2, 1), fighter(2, -1)];
    this.time = 60; this.result = ''; this.elapsed = 0; this.cpuClock = 0;
  }
  step(dt, inputs) {
    if (this.result) return;
    this.elapsed += dt;
    this.time = Math.max(0, 60 - this.elapsed);
    const [a, b] = this.players;
    a.facing = a.x <= b.x ? 1 : -1; b.facing = -a.facing;
    let second = inputs[1];
    if (this.mode === 'cpu') {
      this.cpuClock += dt;
      const distance = Math.abs(a.x - b.x);
      second = {
        move: distance > 1.55 ? b.facing : distance < .85 ? -b.facing : 0,
        punch: distance < 1.8 && Math.sin(this.cpuClock * 4) > .1,
        kick: distance < 1.95 && Math.sin(this.cpuClock * 2.7) > .85,
        jump: distance > 2.5 && Math.sin(this.cpuClock * 1.6) > .99
      };
    }
    const controls = [inputs[0], second];
    for (let i = 0; i < 2; i++) {
      const p = this.players[i], c = controls[i] || {};
      p.hit = Math.max(0, p.hit - dt);
      p.attack = Math.max(0, p.attack - dt);
      p.moving = false;
      if (p.hit === 0) {
        if (!p.attack) {
          const move = clamp(c.move || 0, -1, 1);
          p.x = clamp(p.x + move * 3.1 * dt, -5, 5);
          p.moving = !!move;
          if (move) p.walk += dt * 11;
          if (c.jump && p.y === 0) p.vy = 5.3;
          if (c.punch || c.kick) {
            p.attackType = c.kick ? 2 : 1;
            p.attack = c.kick ? .48 : .32;
            p.hitThisAttack = false;
          }
        }
      }
      p.vy -= 13 * dt;
      p.y = Math.max(0, p.y + p.vy * dt);
      if (p.y === 0) p.vy = 0;
    }
    if (Math.abs(a.x - b.x) < .72 && Math.abs(a.y - b.y) < .8) {
      const sign = a.x <= b.x ? 1 : -1;
      const overlap = (.72 - Math.abs(a.x - b.x)) / 2;
      a.x = clamp(a.x - sign * overlap, -5, 5);
      b.x = clamp(b.x + sign * overlap, -5, 5);
    }
    const hits = [];
    for (let i = 0; i < 2; i++) {
      const p = this.players[i], q = this.players[1-i];
      const duration = p.attackType === 2 ? .48 : .32;
      if (p.attack > 0 && p.attack < duration * .7 && !p.hitThisAttack &&
          Math.abs(p.x - q.x) < (p.attackType === 2 ? 1.9 : 1.45) &&
          Math.abs(p.y - q.y) < .85 && (q.x - p.x) * p.facing > 0) {
        p.hitThisAttack = true;
        hits.push([q, p.attackType === 2 ? 12 : 8, p.facing]);
      }
    }
    for (const [q, damage, direction] of hits) {
      q.hp = Math.max(0, q.hp - damage); q.hit = .19;
      q.x = clamp(q.x + direction * .22, -5, 5);
    }
    if (!a.hp || !b.hp || !this.time) {
      this.result = a.hp === b.hp ? 'Hòa' : a.hp > b.hp ? 'P1 thắng' : 'P2 thắng';
    }
  }
}
