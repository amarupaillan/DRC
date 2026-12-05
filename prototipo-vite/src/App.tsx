import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BoardView, EXTRA_TOGGLES, layerColorVar } from './components/BoardView';
import { ContextPanel } from './components/ContextPanel';
import { RulesPanel } from './components/RulesPanel';
import { RunPanel } from './components/RunPanel';
import { Alert, FileButton } from './components/ui';
import { buildBundle, download, type Feedback, type UserContext } from './lib/bundle';
import { runRule, type StepResult } from './lib/engine';
import { interpretRemote, solveRemote } from './lib/interpreter';
import { parseBoard, summarize, type Board } from './lib/kicad';
import { loadRuleLayer, normalizeCheck, type Rule, type RuleLayer } from './lib/rules';
import { baseSolution } from './lib/solutions';

const SAMPLES = `${import.meta.env.BASE_URL}samples/`;
const SAMPLE_RULES = ['reglas-fabricacion.json', 'reglas-alimentacion.md', 'reglas-usb.kicad_dru'];
const ENDPOINT_KEY = 'drc.endpoint';
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function fetchText(name: string): Promise<string> {
  const res = await fetch(SAMPLES + name);
  if (!res.ok) throw new Error(`No se pudo leer el ejemplo ${name} (${res.status}).`);
  return res.text();
}

export function App() {
  const [board, setBoard] = useState<Board | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const [visible, setVisible] = useState<Record<string, boolean>>({});

  const [layers, setLayers] = useState<RuleLayer[]>([]);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [interpreting, setInterpreting] = useState(false);

  const [steps, setSteps] = useState<StepResult[]>([]);
  const [running, setRunning] = useState(false);
  const [selectedRule, setSelectedRule] = useState<string | null>(null);
  const [selectedFinding, setSelectedFinding] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  const [context, setContext] = useState<UserContext>({ boardType: '', fabricator: '', notes: '' });
  const [endpoint, setEndpoint] = useState(() => localStorage.getItem(ENDPOINT_KEY) ?? '');
  const [solving, setSolving] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);

  const plan = useMemo(() => layers.filter((l) => l.enabled).flatMap((l) => l.rules), [layers]);
  const rulesById = useMemo(() => new Map(layers.flatMap((l) => l.rules.map((r) => [r.id, r] as const))), [layers]);
  const stepsByRule = useMemo(() => new Map(steps.map((s) => [s.ruleId, s] as const)), [steps]);
  const findings = useMemo(() => steps.flatMap((s) => s.findings), [steps]);
  const shown = useMemo(() => (selectedRule ? findings.filter((f) => f.ruleId === selectedRule) : findings), [findings, selectedRule]);
  const finding = findings.find((f) => f.id === selectedFinding) ?? null;
  const pending = layers.reduce((n, l) => n + l.rules.filter((r) => r.interp === 'pendiente').length, 0);

  const resetRun = useCallback(() => {
    setRunning(false);
    setSteps([]);
    setSelectedFinding(null);
  }, []);

  // Cambiar la placa o el plan invalida lo ejecutado: un resultado viejo no se muestra como vigente.
  useEffect(resetRun, [board, plan, resetRun]);
  useEffect(() => setFeedback({}), [board]);
  useEffect(() => localStorage.setItem(ENDPOINT_KEY, endpoint), [endpoint]);

  // ?demo en la URL: abre la placa y las capas de ejemplo y corre la prueba. Para mostrar sin clics.
  const [autoRun, setAutoRun] = useState(() => new URLSearchParams(location.search).has('demo'));
  const booted = useRef(false);
  useEffect(() => {
    if (!autoRun || booted.current) return;
    booted.current = true;
    void loadSamples('board');
    void loadSamples('rules');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!autoRun || !board || !plan.length) return;
    setAutoRun(false);
    setRunning(true);
  }, [autoRun, board, plan]);
  // En modo demo, al terminar queda elegido el primer hallazgo para que el área 03 se vea con datos.
  const demoPick = useRef(new URLSearchParams(location.search).has('demo'));
  useEffect(() => {
    if (!demoPick.current || running || !steps.length || steps.length < plan.length) return;
    demoPick.current = false;
    const first = steps.flatMap((x) => x.findings)[0];
    if (first) setSelectedFinding(first.id);
  }, [running, steps, plan]);

  // Ejecución paso a paso: una regla por tic, con pausa para que el avance se pueda leer.
  useEffect(() => {
    if (!running || !board) return;
    if (steps.length >= plan.length) {
      setRunning(false);
      return;
    }
    const id = setTimeout(() => setSteps((s) => (s.length < plan.length ? [...s, runRule(board, plan[s.length])] : s)), 70);
    return () => clearTimeout(id);
  }, [running, steps, plan, board]);

  const stepOnce = () => {
    if (board && steps.length < plan.length) setSteps([...steps, runRule(board, plan[steps.length])]);
  };

  const openBoard = useCallback((text: string, name: string) => {
    try {
      const b = parseBoard(text, name);
      setBoard(b);
      setBoardError(null);
      setVisible(Object.fromEntries([...b.copperLayers, ...EXTRA_TOGGLES].map((k) => [k, true])));
    } catch (e) {
      setBoardError(`${name}: ${msg(e)}`);
    }
  }, []);

  const openBoardFile = useCallback(
    async (file: File) => {
      if (!/\.kicad_pcb$/i.test(file.name)) return setBoardError(`${file.name}: se espera un archivo .kicad_pcb de KiCad.`);
      openBoard(await file.text(), file.name);
    },
    [openBoard],
  );

  const addLayers = (entries: { text: string; name: string }[]) => {
    const added: RuleLayer[] = [];
    const errors: string[] = [];
    for (const { text, name } of entries) {
      try {
        added.push(loadRuleLayer(text, name));
      } catch (e) {
        errors.push(`${name}: ${msg(e)}`);
      }
    }
    if (added.length) setLayers((l) => [...l, ...added]);
    setRuleError(errors.length ? errors.join(' ') : null);
  };

  const loadSamples = async (what: 'board' | 'rules') => {
    try {
      if (what === 'board') openBoard(await fetchText('demo.kicad_pcb'), 'demo.kicad_pcb');
      else addLayers(await Promise.all(SAMPLE_RULES.map(async (name) => ({ name, text: await fetchText(name) }))));
    } catch (e) {
      if (what === 'board') setBoardError(msg(e));
      else setRuleError(msg(e));
    }
  };

  const patchRule = (id: string, patch: Partial<Rule>) => setLayers((ls) => ls.map((l) => ({ ...l, rules: l.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) })));

  const interpretPending = async () => {
    setInterpreting(true);
    setRuleError(null);
    const summary = board ? summarize(board) : null;
    try {
      for (const rule of layers.flatMap((l) => l.rules).filter((r) => r.interp === 'pendiente')) {
        const res = await interpretRemote(endpoint, rule.text, summary);
        if (!res.check) {
          patchRule(rule.id, { note: res.note || 'El modelo tampoco pudo convertir esta regla en un chequeo.' });
          continue;
        }
        const { check, error } = normalizeCheck(res.check);
        patchRule(rule.id, check ? { check, interp: 'modelo', note: res.note } : { note: `El modelo devolvió un chequeo inválido: ${error}.` });
      }
    } catch (e) {
      setRuleError(msg(e));
    } finally {
      setInterpreting(false);
    }
  };

  const solve = async () => {
    const rule = finding && rulesById.get(finding.ruleId);
    if (!finding || !rule) return;
    setSolving(true);
    setModelError(null);
    try {
      const res = await solveRemote(endpoint, { finding, rule, base_solution: baseSolution(finding, rule), user_context: context, board: board ? summarize(board) : null });
      if (typeof res.solution !== 'string' || !res.solution.trim()) throw new Error('El modelo respondió sin el campo "solution".');
      setFeedback((f) => ({ ...f, [finding.id]: { ...f[finding.id], modelSolution: res.solution } }));
    } catch (e) {
      setModelError(msg(e));
    } finally {
      setSolving(false);
    }
  };

  const verdicts = Object.values(feedback);
  const facts = board ? summarize(board) : null;

  return (
    <div className="app">
      <header className="top">
        <h1 className="brand">
          DRC <small>banco de reglas</small>
        </h1>
        <div className="facts mono">
          {facts ? (
            <>
              <span>
                <b>{facts.file}</b>
              </span>
              <span>
                <b>
                  {facts.size_mm[0]} × {facts.size_mm[1]}
                </b>{' '}
                mm
              </span>
              <span>
                <b>{facts.copper_layers.length}</b> capas
              </span>
              <span>
                <b>{facts.tracks}</b> pistas
              </span>
              <span>
                <b>{facts.vias}</b> vías
              </span>
              <span>
                <b>{facts.pads}</b> pads
              </span>
              <span>
                <b>{facts.nets}</b> redes
              </span>
            </>
          ) : (
            <span>Sin placa cargada</span>
          )}
        </div>
        <div className="top-actions">
          <FileButton accept=".kicad_pcb" onFiles={(f) => openBoardFile(f[0])} primary={!board}>
            {board ? 'Cambiar placa' : 'Cargar placa'}
          </FileButton>
        </div>
      </header>

      <main className="work">
        <RulesPanel
          layers={layers}
          steps={stepsByRule}
          selectedRule={selectedRule}
          error={ruleError}
          pending={pending}
          endpoint={endpoint}
          interpreting={interpreting}
          onFiles={async (files) => addLayers(await Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() }))))}
          onSamples={() => loadSamples('rules')}
          onToggle={(id) => setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, enabled: !l.enabled } : l)))}
          onRemove={(id) => setLayers((ls) => ls.filter((l) => l.id !== id))}
          onSelectRule={setSelectedRule}
          onInterpret={interpretPending}
        />

        <section className="area area-board" aria-labelledby="h-board">
          <header className="area-h">
            <span className="n">02</span>
            <h2 id="h-board">Prueba</h2>
            <div className="grow" />
            {board && (
              <div className="toggles" role="group" aria-label="Qué se dibuja en la placa">
                {[...board.copperLayers, ...EXTRA_TOGGLES].map((key) => (
                  <button key={key} type="button" className="toggle" aria-pressed={!!visible[key]} onClick={() => setVisible((v) => ({ ...v, [key]: !v[key] }))} style={key.endsWith('.Cu') ? ({ '--c': `var(${layerColorVar(board, key)})` } as CSSProperties) : undefined}>
                    {key.endsWith('.Cu') && <i />}
                    {key}
                  </button>
                ))}
              </div>
            )}
          </header>
          {board && (boardError || board.warnings.length > 0) && (
            <div className="notices">
              {boardError && <Alert>{boardError}</Alert>}
              {board.warnings.map((w) => (
                <Alert key={w} warn>
                  {w}
                </Alert>
              ))}
            </div>
          )}
          <div
            className={`stage${dropping ? ' drop' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDropping(true);
            }}
            onDragLeave={() => setDropping(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDropping(false);
              const file = e.dataTransfer.files[0];
              if (file) void openBoardFile(file);
            }}
          >
            {board ? (
              <>
                <BoardView board={board} findings={shown} selectedId={selectedFinding} onSelect={setSelectedFinding} visible={visible} />
              </>
            ) : (
              <div className="empty">
                <h3>Carga la placa a probar</h3>
                <p>
                  Arrastra acá un <code>.kicad_pcb</code> o usa el botón de arriba. El archivo se lee en este navegador y no se envía a ningún servidor.
                </p>
                {boardError && <Alert>{boardError}</Alert>}
                <button type="button" className="btn" onClick={() => loadSamples('board')}>
                  Abrir la placa de ejemplo (sintética, 4 capas)
                </button>
              </div>
            )}
          </div>
        </section>

        <RunPanel
          plan={plan}
          steps={steps}
          running={running}
          hasBoard={!!board}
          selectedRule={selectedRule}
          selectedFinding={selectedFinding}
          onRunAll={() => setRunning(true)}
          onStep={stepOnce}
          onReset={resetRun}
          onSelectRule={setSelectedRule}
          onSelectFinding={setSelectedFinding}
        />

        <ContextPanel
          context={context}
          onContext={setContext}
          finding={finding}
          rule={finding ? rulesById.get(finding.ruleId) ?? null : null}
          feedback={(finding && feedback[finding.id]) || {}}
          onFeedback={(patch) => finding && setFeedback((f) => ({ ...f, [finding.id]: { ...f[finding.id], ...patch } }))}
          endpoint={endpoint}
          onEndpoint={setEndpoint}
          solving={solving}
          modelError={modelError}
          onSolve={solve}
          stats={{ findings: findings.length, confirmed: verdicts.filter((v) => v.verdict === 'confirmado').length, falsePositive: verdicts.filter((v) => v.verdict === 'falso_positivo').length }}
          canExport={!!board || layers.length > 0}
          onExport={() => download(`drc-contexto-${new Date().toISOString().slice(0, 10)}.json`, buildBundle(board, layers, steps, feedback, context))}
        />
      </main>
    </div>
  );
}
