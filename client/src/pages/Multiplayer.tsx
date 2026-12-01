import { useState } from 'react';
import { useApp } from '../store/app';
import { PageHeader, Panel, Btn } from '../components/ui';
import { net } from '../services/socket';
import { useProfile } from '../store/profile';

export default function Multiplayer() {
  const app = useApp();
  const name = useProfile((s) => s.name);
  const [code, setCode] = useState(app.inviteCode ?? '');
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    const r = await net.create({ trackId: app.quick.trackId, laps: app.quick.laps, difficulty: app.quick.difficulty, aiFill: true, maxRacers: 8 });
    setBusy(false);
    if (r.ok) app.go('lobby'); else app.notify(r.error ?? 'Could not create room', 'error');
  };
  const join = async () => {
    setBusy(true);
    const r = await net.join(code.trim().toUpperCase());
    setBusy(false);
    if (r.ok) { app.setInvite(null); app.go('lobby'); } else app.notify(r.error ?? 'Could not join', 'error');
  };
  return (
    <div className="absolute inset-0 bg-black/65 overflow-y-auto p-6 md:p-10">
      <PageHeader title="Play With Friends" sub="Private online rooms • up to 8 racers" />
      <div className="grid md:grid-cols-2 gap-5 max-w-4xl">
        <Panel className="p-7 flex flex-col gap-4">
          <div className="font-display text-2xl">Create a room</div>
          <p className="text-slate-300">Host a private race. Share the 6-character code or invite link, pick the track and fill empty grid slots with AI.</p>
          <div className="flex-1" />
          <Btn variant="turbo" className="text-xl py-3.5" disabled={busy} onClick={create}>Create room</Btn>
        </Panel>
        <Panel className="p-7 flex flex-col gap-4">
          <div className="font-display text-2xl">Join a room</div>
          <p className="text-slate-300">Enter the room code from your friend.</p>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} placeholder="ABC123"
            className="rounded-xl bg-black/50 border border-white/10 px-4 py-4 text-center font-display text-4xl tracking-[0.4em] outline-none focus:border-turbo-400 uppercase" />
          <Btn variant="turbo" className="text-xl py-3.5" disabled={busy || code.length !== 6} onClick={join}>Join room</Btn>
        </Panel>
      </div>
      <p className="text-slate-400 text-sm mt-6">Racing as <b className="text-white">{name}</b>. Change your name and car in the Profile and Garage.</p>
    </div>
  );
}
