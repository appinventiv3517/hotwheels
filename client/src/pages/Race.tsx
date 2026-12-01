import { useEffect, useRef, useState } from 'react';
import type { RaceResults } from '@turbo/shared';
import { useApp } from '../store/app';
import { useProfile } from '../store/profile';
import { useHud } from '../store/hud';
import { GameEngine } from '../game/core/Engine';
import { LocalRace } from '../game/core/LocalRace';
import { NetRace } from '../game/core/NetRace';
import { Hud, ControlsGuide } from '../components/Hud';
import { Btn } from '../components/ui';
import { net } from '../services/socket';
import { AudioEngine } from '../game/audio/AudioEngine';

export default function Race() {
  const app = useApp();
  const session = app.session;
  const seen = useProfile((s) => s.seenControls);
  const [guide, setGuide] = useState(!seen);
  const ctrl = useRef<LocalRace | NetRace | null>(null);

  const finish = (r: RaceResults, myId: string, isNet: boolean) => {
    const rec = useProfile.getState().recordRace(r, myId);
    if (!isNet) {
      const me = r.entries.find((e) => e.id === myId);
      if (me) fetch('/api/leaderboard', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...r, entries: [{ ...me, name: useProfile.getState().name }] }) }).catch(() => {});
    }
    useApp.getState().setResults({ results: r, myId, net: isNet, ...rec });
    useApp.getState().go('results');
  };

  useEffect(() => {
    if (!session) { app.go('menu'); return; }
    if (session.kind === 'local' && guide) return; // wait for the controls guide
    const eng = GameEngine.get();
    AudioEngine.get().unlock();
    if (session.kind === 'local') {
      const c = session.config;
      const world = eng.world(c.trackId);
      ctrl.current = new LocalRace(world, { ...c, onFinish: (r, id) => finish(r, id, false) });
    } else {
      const world = eng.world(session.start.settings.trackId);
      ctrl.current = new NetRace(world, session.start, (r, id) => finish(r, id, true));
    }
    eng.setController(ctrl.current);
    return () => { /* controller stays alive for the results screen; the director replaces it */ };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.nonce, guide]);

  const closeGuide = () => { setGuide(false); useProfile.getState().set({ seenControls: true }); };
  const resume = () => { const c = ctrl.current; if (c instanceof LocalRace) c.togglePause(); else useHud.setState({ paused: false }); };
  const quit = () => {
    if (session?.kind === 'net') { net.leave(); app.setRoom(null); }
    useHud.setState({ paused: false, active: false });
    app.go(session?.kind === 'net' ? 'multiplayer' : 'menu');
  };
  const restart = () => { if (session?.kind === 'local') { useHud.setState({ paused: false }); app.startLocal(session.config); } };

  const pauseMenu = (
    <div className="absolute inset-0 z-30 grid place-items-center bg-black/60 pointer-events-auto">
      <div className="glass rounded-3xl p-8 w-[340px] flex flex-col gap-3 anim-pop">
        <div className="font-display text-4xl italic text-center mb-2">PAUSED</div>
        {session?.kind === 'net' && <div className="text-center text-sm text-slate-400 -mt-2 mb-1">Online race keeps running</div>}
        <Btn variant="turbo" className="text-xl" onClick={resume}>Resume</Btn>
        {session?.kind === 'local' && <Btn onClick={restart}>Restart race</Btn>}
        <Btn onClick={() => setGuide(true)}>Controls</Btn>
        <Btn onClick={quit}>{session?.kind === 'net' ? 'Leave online race' : 'Quit to menu'}</Btn>
      </div>
    </div>
  );

  return (
    <div className="absolute inset-0">
      <Hud onPauseMenu={pauseMenu} />
      {guide && <ControlsGuide onClose={closeGuide} />}
      <button className="absolute top-4 left-[210px] pointer-events-auto glass-light rounded-lg px-3 py-1.5 text-sm font-bold hover:bg-white/10" onClick={() => { const c = ctrl.current; if (c instanceof LocalRace) c.togglePause(); else useHud.setState({ paused: !useHud.getState().paused }); }}>❚❚</button>
    </div>
  );
}
