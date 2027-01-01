import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useGa1a } from '../lib/store';

const FALLBACK_STEPS = [
  'Loading your workspace…',
  'Checking your cloud session…',
  'Syncing projects…',
  'Preparing the 3D viewport…',
];

/** Branded boot/loading screen shown while local projects load and the
 *  cloud session is checked (see store.init). */
export default function LoadingScreen() {
  const bootStep = useGa1a((s) => s.bootStep);
  const [cycle, setCycle] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setCycle((c) => c + 1), 550);
    return () => clearInterval(t);
  }, []);

  const step = bootStep || FALLBACK_STEPS[cycle % FALLBACK_STEPS.length];

  return (
    <div className="loading-screen" role="status" aria-label={`GA1A is loading — ${step}`}>
      <div className="loading-inner">
        <div className="brand-mark loading-brand">G<span>1</span>A</div>
        <p className="loading-sub">Universal Design &amp; Engineering Platform</p>
        <div className="loading-bar" aria-hidden="true"><span /></div>
        <p className="loading-step"><Loader2 size={15} className="spin" /> {step}</p>
        <div className="loading-dots" aria-hidden="true"><span /><span /><span /></div>
      </div>
    </div>
  );
}
