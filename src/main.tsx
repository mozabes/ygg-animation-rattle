import '@mozabes/ygg-ui/styles';
import { Button, Heading, Link, Range, Select, Stack, Text } from '@mozabes/ygg-ui';
import { StrictMode, type CSSProperties, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { openPair, type Facts, type Pair, type Times, type Which } from './pair';
import styles from './page.module.css';

const files = import.meta.glob<string>('../../ygg-animation/samples/**/*.yggab', { query: '?url', import: 'default', eager: true });
// `npm run stress` makes these.
const heavy = import.meta.glob<string>('../build/stress/*.yggab', { query: '?url', import: 'default', eager: true });
const samples = Object.entries({ ...files, ...heavy }).map(([path, url]) => {
  const [, folder = 'features', name] = path.match(/(?:samples|build)\/(?:(\w+)\/)?([^/]+)\.yggab$/)!;
  return { id: `${folder}/${name}`, folder, name: name.replace(/^f-/, '').replaceAll(/[-_]/g, ' '), url };
});
const BOTH: Which = { rattle: true, typescript: true };
const NEITHER: Which = { rattle: false, typescript: false };
const FOLDERS = { showcase: 'Showcase', real: 'Real files', motion: 'Motion', stress: 'Stress tests', features: 'One feature each' };

function App() {
  const [id, setId] = useState('showcase/aurora');
  const mine = useRef<HTMLDivElement>(null);
  const other = useRef<HTMLDivElement>(null);
  const pair = useRef<Pair>(null);
  const frame = useRef(0);
  const [facts, setFacts] = useState<Facts | null>(null);
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(BOTH);
  const isPlaying = playing.rattle || playing.typescript;
  const latest = useRef(playing);
  latest.current = playing;
  // Set when paused players have a frame to draw too: the first one, or one picked with the slider.
  const isDue = useRef(true);
  const [times, setTimes] = useState<Times | null>(null);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let isOpen = true;
    let request = 0;
    setProblem('');
    setTimes(null);
    // A canvas keeps the kind of context it was first given, so each animation gets new ones.
    const canvases = [mine, other].map((box) => {
      const canvas = document.createElement('canvas');
      // The TypeScript player picks a size of its own if there is none here.
      canvas.style.width = canvas.style.height = '100%';
      box.current!.replaceChildren(canvas);
      return canvas;
    });
    async function start() {
      const bytes = new Uint8Array(await (await fetch(samples.find((it) => it.id === id)!.url)).arrayBuffer());
      if (!isOpen) return;
      const it = await openPair(canvases[0], canvases[1], bytes);
      if (!isOpen) return it.close();
      pair.current = it;
      const { inPoint, outPoint, frameRate } = it.facts;
      frame.current = inPoint;
      isDue.current = true;
      setFacts(it.facts);
      let last = performance.now(), said = last;
      const step = (now: number) => {
        request = requestAnimationFrame(step);
        const passed = Math.max(0, now - last);
        last = now;
        const { rattle, typescript } = latest.current;
        if (rattle || typescript) {
          const length = outPoint - inPoint;
          frame.current = inPoint + ((frame.current - inPoint + (passed * frameRate) / 1000) % length);
          setShown(frame.current);
        }
        it.draw(frame.current, isDue.current ? BOTH : latest.current);
        isDue.current = false;
        if (now - said > 1000) {
          said = now;
          setTimes(it.times());
        }
      };
      request = requestAnimationFrame(step);
    }
    start().catch((error) => isOpen && setProblem(error instanceof Error ? error.message : String(error)));
    return () => {
      isOpen = false;
      cancelAnimationFrame(request);
      pair.current?.close();
      pair.current = null;
    };
  }, [id]);

  const timeOf = (which: keyof Which) => {
    if (!playing[which]) return 'paused';
    const time = times?.[which];
    return time === undefined ? 'measuring' : `${time.toFixed(1)} ms a frame`;
  };
  const figure = (box: typeof mine, name: string, which: keyof Which) => (
    <figure className={styles.figure}>
      <div ref={box} className={styles.picture} />
      <figcaption>
        <Stack gap="xSmall">
          <Text weight="medium">{name}</Text>
          <Text size="small" tone="muted" mono>{timeOf(which)}</Text>
        </Stack>
        <Button
          aria-label={`${playing[which] ? 'Pause' : 'Play'} ${name}`}
          onClick={() => setPlaying({ ...playing, [which]: !playing[which] })}
        >
          {playing[which] ? 'Pause' : 'Play'}
        </Button>
      </figcaption>
    </figure>
  );

  return (
    <div className={styles.layout}>
      <aside className={styles.panel}>
        <Stack gap="3xLarge">
          <Stack gap="medium">
            <Heading level={1} size="xLarge">ygg-animation in Rattle</Heading>
            <Text tone="muted">
              One animation in two players. The first is written in <Link href="https://github.com/anthropics/rattle">Rattle</Link>,
              compiled to wasm, and draws with WebGPU. The second is the TypeScript player.
            </Text>
          </Stack>

          <Stack gap="xLarge">
            <Select label="Animation" value={id} onChange={(e) => setId(e.target.value)}>
              {Object.entries(FOLDERS).map(([folder, label]) => (
                <optgroup key={folder} label={label}>
                  {samples.filter((it) => it.folder === folder).map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                </optgroup>
              ))}
            </Select>
            <Range
              label={`Frame: ${Math.floor(shown)}`} min={facts?.inPoint ?? 0} max={(facts?.outPoint ?? 1) - 0.01} step={0.01} value={shown}
              onChange={(e) => {
                setPlaying(NEITHER);
                frame.current = Number(e.target.value);
                isDue.current = true;
                setShown(frame.current);
              }}
            />
            <div>
              <Button variant="primary" onClick={() => setPlaying(isPlaying ? NEITHER : BOTH)}>{isPlaying ? 'Pause both' : 'Play both'}</Button>
            </div>
          </Stack>

          <Text size="small" tone="muted">
            Pause one player to see the other run alone. The times are for each player&apos;s own code. The work that the browser and the GPU do after isn&apos;t counted.
          </Text>
        </Stack>
      </aside>

      <main className={styles.stage}>
        {problem && <Text role="alert">{problem}</Text>}
        {!problem && !!facts?.leftOut.length && (
          <Text className={styles.note}>
            This file has {facts.leftOut.join(' and ')}, which the Rattle player doesn&apos;t draw yet, so the two differ.
          </Text>
        )}
        <div className={styles.pair} hidden={!!problem} style={{ '--shape': facts ? facts.width / facts.height : 1.6 } as CSSProperties}>
          {figure(mine, 'Rattle', 'rattle')}
          {figure(other, 'TypeScript', 'typescript')}
        </div>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
