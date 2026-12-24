// Real recordings: thuds, slaps, whooshes, pigs, chain-link, a ring bell and a hall full of people. Sources are in the README.
const CLIPS = { punch: 4, kick: 6, slap: 5, swing: 6, grunt: 5, squeal: 3, wail: 3, fence: 5, drop: 4, fall: 2, bell: 1, gasp: 3, cheer: 2, ovation: 1, crowd: 1 };
const LOUD = 0.8, MURMUR = 0.32; // everything together, and the crowd when nothing happens
const LOOP = { from: 0.2, length: 16 }; // the crowd repeats after exactly this many seconds, with spare sound on both ends
const REST = 0.07; // seconds before the same kind of sound may play again

export class Sound {
  constructor() {
    this.muted = false;
    this.last = {}; // kind -> { take, time } of its latest clip
    const load = async (name) => (await fetch(`assets/sounds/${name}.mp3`)).arrayBuffer();
    this.files = Object.entries(CLIPS).flatMap(([kind, takes]) => Array.from({ length: takes }, (_, i) => ({ kind, data: load(`${kind}-${i + 1}`).catch(() => null) })));
  }

  /** Browsers only allow audio after a click or key press. */
  async wake() {
    if (this.audio) return this.audio.state === 'running' || this.audio.resume();
    const audio = this.audio = new AudioContext();
    this.out = new GainNode(audio, { gain: this.muted ? 0 : LOUD });
    this.out.connect(new DynamicsCompressorNode(audio, { threshold: -14, ratio: 5, attack: 0.002, release: 0.2 })).connect(audio.destination);
    const takes = Object.fromEntries(Object.keys(CLIPS).map((kind) => [kind, []]));
    await Promise.all(this.files.map(async ({ kind, data }) => {
      const file = await data, take = file && await audio.decodeAudioData(file).catch(() => null);
      if (take) takes[kind].push(take);
    }));
    this.takes = takes;
    this.murmur();
  }

  toggle() {
    this.muted = !this.muted;
    if (this.audio) this.out.gain.setTargetAtTime(this.muted ? 0 : LOUD, this.audio.currentTime, 0.02);
    return this.muted;
  }

  /** Play a random take, never the same one twice in a row, each time at a slightly different pitch. */
  play(kind, volume = 1, { pitch = 1, delay = 0 } = {}) {
    const takes = this.takes?.[kind], now = this.audio?.currentTime + delay, last = this.last[kind];
    if (!takes?.length || Math.abs(now - last?.time) < REST) return;
    const others = takes.filter((take) => take !== last?.take), take = others[Math.floor(Math.random() * others.length)] ?? takes[0];
    this.last[kind] = { take, time: now };
    const source = new AudioBufferSourceNode(this.audio, { buffer: take, playbackRate: pitch * (0.94 + Math.random() * 0.12) });
    source.connect(new GainNode(this.audio, { gain: volume })).connect(this.out);
    source.start(now);
  }

  murmur() {
    const [buffer] = this.takes.crowd;
    if (!buffer) return;
    this.crowd = new GainNode(this.audio, { gain: MURMUR });
    const source = new AudioBufferSourceNode(this.audio, { buffer, loop: true, loopStart: LOOP.from, loopEnd: LOOP.from + LOOP.length });
    source.connect(this.crowd).connect(this.out);
    source.start();
  }

  /** strength: 0..1 */
  hit(strength, guarded) {
    if (guarded) return this.play('slap', 0.5 + 0.4 * strength, { pitch: 0.8 });
    this.play('punch', 0.7 + 0.5 * strength);
    this.play('slap', 0.25 + 0.45 * strength);
    if (strength > 0.5) this.play('kick', 0.5 + 0.7 * strength);
  }

  swing(heavy) { this.play('swing', heavy ? 0.7 : 0.45, { pitch: heavy ? 0.8 : 1.1 }); }
  fence(strength) { this.play('fence', 0.35 + 0.8 * strength); }

  floor(strength) {
    this.play('drop', 0.4 + 0.8 * strength);
    if (strength > 0.55) this.play('fall', strength);
  }

  /** What a pig has to say: a 'grunt', a 'squeal' or a long 'wail'. Big pigs sound big. */
  voice(kind, { weight }, volume) { this.play(kind, volume, { pitch: 1.05 / Math.sqrt(weight) }); }

  /** The hall answers. excitement: 0..1 */
  cheer(excitement) {
    if (!this.crowd) return;
    const { gain } = this.crowd, now = this.audio.currentTime;
    this.play(excitement < 0.5 ? 'gasp' : 'cheer', 0.4 + 0.6 * excitement);
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(MURMUR * (1 + 2 * excitement), now, 0.08);
    gain.setTargetAtTime(MURMUR, now + 0.6 + 2 * excitement, 1);
  }

  /** Applause for the champion. */
  ovation() { this.play('ovation', 0.9); }

  bell(times = 1) { for (let i = 0; i < times; i++) this.play('bell', 0.8, { delay: i * 0.34 }); }
}
