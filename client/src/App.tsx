import { useEffect, useRef } from 'react';
import { useApp } from './store/app';
import { useSettings } from './store/settings';
import { GameEngine } from './game/core/Engine';
import { LocalRace } from './game/core/LocalRace';
import { AudioEngine } from './game/audio/AudioEngine';
import { initNetListeners } from './services/netEvents';
import { net } from './services/socket';
import MainMenu from './pages/MainMenu';
import RaceSetup from './pages/RaceSetup';
import Multiplayer from './pages/Multiplayer';
import Lobby from './pages/Lobby';
import Tracks from './pages/Tracks';
import Garage from './pages/Garage';
import Leaderboard from './pages/Leaderboard';
import Profile from './pages/Profile';
import Settings from './pages/Settings';
import Race from './pages/Race';
import Results from './pages/Results';

let demo: LocalRace | null = null;

/** Keeps an attract-mode AI race running behind the menus. */
function useSceneDirector() {
  const screen = useApp((s) => s.screen);
  useEffect(() => {
    const eng = GameEngine.get();
    if (screen === 'race') { demo = null; return; }
    if (screen === 'results' && eng.active && eng.active !== demo) return;
    if (demo && eng.active === demo) return;
    demo = new LocalRace(eng.world('garage-gp'), { trackId: 'garage-gp', mode: 'race', laps: 999, opponents: 5, difficulty: 'hard', demo: true });
    eng.setController(demo);
    AudioEngine.get().music(true, 'menu');
  }, [screen]);
}

export default function App() {
  const screen = useApp((s) => s.screen);
  const room = useApp((s) => s.room);
  const toast = useApp((s) => s.toast);
  const quality = useSettings((s) => s.quality);
  const canvasRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const eng = GameEngine.get();
    eng.mount(canvasRef.current!);
    eng.setQuality(quality);
    const st = useSettings.getState();
    AudioEngine.get().setVolumes({ master: st.master, sfx: st.sfx, music: st.music, engine: st.engine });
    const unlock = () => AudioEngine.get().unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    // invitation link ?room=CODE
    const code = new URLSearchParams(location.search).get('room');
    if (code) {
      initNetListeners();
      useApp.getState().setInvite(code.toUpperCase());
      history.replaceState(null, '', location.pathname);
      net.join(code.toUpperCase()).then((r) => {
        if (r.ok) useApp.getState().go('lobby');
        else { useApp.getState().notify(r.error ?? 'Could not join room', 'error'); useApp.getState().go('multiplayer'); }
      });
    }
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (screen === 'multiplayer' || screen === 'lobby' || room) initNetListeners(); }, [screen, room]);
  useSceneDirector();

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={canvasRef} className="absolute inset-0" />
      <div className="absolute inset-0">
        {screen === 'menu' && <MainMenu />}
        {screen === 'quick' && <RaceSetup mode="race" />}
        {screen === 'timetrial' && <RaceSetup mode="timetrial" />}
        {screen === 'multiplayer' && <Multiplayer />}
        {screen === 'lobby' && <Lobby />}
        {screen === 'tracks' && <Tracks />}
        {screen === 'garage' && <Garage />}
        {screen === 'leaderboard' && <Leaderboard />}
        {screen === 'profile' && <Profile />}
        {screen === 'settings' && <Settings />}
        {screen === 'race' && <Race key={useApp.getState().session?.nonce} />}
        {screen === 'results' && <Results />}
      </div>
      {toast && (
        <div key={toast.id} className={`absolute bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-xl px-5 py-3 font-semibold anim-pop shadow-2xl ${toast.kind === 'error' ? 'bg-red-600' : 'bg-slate-800 border border-white/10'}`}
          onAnimationEnd={() => setTimeout(() => useApp.setState((s) => (s.toast?.id === toast.id ? { toast: null } : s)), 2600)}>
          {toast.text}
        </div>
      )}
    </div>
  );
}
