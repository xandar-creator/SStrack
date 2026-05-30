import React from 'react';
import { Html5QrcodeScanner, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { X, Camera, Smartphone, AlertCircle, Sun, CheckCircle2 } from 'lucide-react';

function ScanGuideAnimation({ activeStep, setActiveStep }) {
  return (
    <div className="flex flex-col h-full justify-between bg-slate-50/50 p-6">
      <div>
        <div className="flex items-center gap-1.5 mb-2">
          <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50/80 px-2.5 py-1 rounded-full uppercase tracking-wider border border-indigo-100/50">
            Guide Assistant
          </span>
        </div>
        <h4 className="text-sm font-bold text-slate-800">
          How to Scan Faster
        </h4>
        <p className="text-xs text-slate-500 mt-1 leading-relaxed">
          Follow these high-precision guides to capture barcodes and QR codes instantaneously.
        </p>
      </div>

      {/* High-Fidelity Animated Simulation Box */}
      <div className="my-5 relative h-36 bg-slate-900 rounded-2xl overflow-hidden border border-slate-800 flex items-center justify-center">
        {/* Subtle grid background */}
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#1e293b_1px,transparent_1px),linear-gradient(to_bottom,#1e293b_1px,transparent_1px)] bg-[size:12px_12px] opacity-25"></div>

        {activeStep === 0 && (
          <div className="flex flex-col items-center justify-center text-center animate-in fade-in duration-300 w-full px-4">
            {/* Barcode Alignment Sim */}
            <div className="relative py-4 px-6 bg-slate-800/40 rounded-xl border border-slate-700/50 flex flex-col items-center justify-center">
              {/* Mock Barcode lines */}
              <div className="flex justify-between items-stretch h-10 w-24 gap-[2px]">
                <div className="w-[3px] bg-slate-300"></div>
                <div className="w-[1px] bg-slate-300"></div>
                <div className="w-[4px] bg-slate-300"></div>
                <div className="w-[2px] bg-slate-300"></div>
                <div className="w-[1px] bg-slate-400"></div>
                <div className="w-[3px] bg-slate-300"></div>
                <div className="w-[1px] bg-slate-500"></div>
                <div className="w-[5px] bg-slate-300"></div>
                <div className="w-[2px] bg-slate-300"></div>
                <div className="w-[3px] bg-slate-300"></div>
                <div className="w-[1px] bg-slate-300"></div>
                <div className="w-[4px] bg-slate-300"></div>
              </div>

              {/* Laser sweeping rotator line */}
              <div 
                className="absolute inset-x-0 h-[2px] transition-all duration-300 pointer-events-none"
                style={{
                  top: '50%',
                  animation: 'laserRotate 3.5s infinite ease-in-out'
                }}
              />
            </div>
            <div className="absolute bottom-2 text-[9px] text-slate-400 font-mono tracking-wide flex items-center justify-center gap-1.5 bg-slate-950/80 px-2 py-0.5 rounded-full border border-slate-800/50">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse"></span>
              Keep laser parallel with code lines
            </div>
          </div>
        )}

        {activeStep === 1 && (
          <div className="flex flex-col items-center justify-center text-center w-full animate-in fade-in duration-300">
            {/* Focus & Distance Sweet spot animation */}
            <div className="relative flex items-center justify-center w-full gap-5">
              {/* Phone Frame */}
              <div className="w-9 h-14 rounded-lg border border-slate-600 bg-slate-800/70 flex items-center justify-center relative shadow-lg">
                <div className="w-5 h-5 rounded-full border border-indigo-400/40 flex items-center justify-center animation-pulse">
                  <div className="w-2 h-2 bg-indigo-500 rounded-full animate-ping"></div>
                </div>
              </div>

              {/* Perfect distance guide bounds */}
              <div className="flex flex-col items-center">
                <span className="text-[8px] text-emerald-400 font-bold bg-emerald-950/80 px-1.5 py-0.5 border border-emerald-800/40 rounded">
                  SWEET SPOT
                </span>
                <div className="flex items-center gap-1 mt-1">
                  <span className="text-[9px] text-slate-400 font-mono">10-15cm</span>
                </div>
                <div className="w-14 h-1 border-t-2 border-b-2 border-dashed border-indigo-500/30 mt-1"></div>
              </div>

              {/* Target Code Card */}
              <div className="w-10 h-10 bg-slate-800/50 border border-slate-700/60 rounded-lg flex items-center justify-center">
                <div className="grid grid-cols-4 gap-[1.5px] p-1 opacity-70">
                  <div className="w-2 h-2 bg-slate-400 rounded-xs"></div>
                  <div className="w-2 h-2 bg-slate-400 rounded-xs"></div>
                  <div className="w-2 h-2 bg-slate-400 rounded-xs"></div>
                  <div className="w-2 h-2 bg-slate-200 rounded-xs"></div>
                </div>
              </div>
            </div>
            <div className="absolute bottom-2 text-[9px] text-slate-400 font-mono tracking-wide flex items-center justify-center gap-1.5 bg-slate-950/80 px-2 py-0.5 rounded-full border border-slate-800/50">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Don't get too close or too far
            </div>
          </div>
        )}

        {activeStep === 2 && (
          <div className="flex flex-col items-center justify-center text-center animate-in fade-in duration-300">
            {/* Ambient Lighting & Glare suppression sim */}
            <div className="relative p-3 bg-slate-800/40 rounded-xl border border-slate-700/50">
              {/* Virtual scanning label with moving glare strip */}
              <div className="w-16 h-12 bg-slate-900 overflow-hidden relative rounded-md border border-slate-800 flex items-center justify-center">
                <div className="w-12 h-8 flex flex-col justify-center gap-1 opacity-60">
                  <div className="h-1.5 bg-slate-400 rounded-xs w-full"></div>
                  <div className="h-1.5 bg-slate-400 rounded-xs w-4/5"></div>
                  <div className="h-1.5 bg-slate-400 rounded-xs w-2/3"></div>
                </div>
                {/* Simulated glare flash overlay */}
                <div 
                  className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent pointer-events-none"
                  style={{
                    animation: 'glareSweep 2.5s infinite ease-in-out'
                  }}
                />
              </div>
            </div>
            <div className="absolute bottom-2 text-[9px] text-slate-400 font-mono tracking-wide flex items-center justify-center gap-1.5 bg-slate-950/80 px-2 py-0.5 rounded-full border border-slate-800/50">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
              Tilt slightly to deflect direct overhead highlights
            </div>
          </div>
        )}
      </div>

      {/* Guide Tab list triggers */}
      <div className="flex flex-col gap-2">
        {[
          { icon: <Camera size={14} className="text-indigo-500" />, title: "Precision Tilt Align", desc: "Hold sensor strictly parallel" },
          { icon: <Smartphone size={14} className="text-emerald-500" />, title: "Sweet Range Distance", desc: "Keep parallel 4-6 inches away" },
          { icon: <Sun size={14} className="text-amber-500" />, title: "Deflect Direct Glare", desc: "Shield light glare or tilt 10°" }
        ].map((step, idx) => (
          <button
            key={idx}
            onClick={() => setActiveStep(idx)}
            className={`flex items-start gap-3 p-2.5 rounded-xl text-left border transition-all duration-200 cursor-pointer ${
              activeStep === idx 
                ? 'bg-white border-indigo-200 text-slate-800 shadow-sm ring-2 ring-indigo-500/5' 
                : 'bg-transparent border-transparent hover:bg-slate-100/80 text-slate-500'
            }`}
          >
            <span className="mt-0.5 shrink-0 bg-slate-100 p-1 rounded-lg border border-slate-200/50 shadow-xs">{step.icon}</span>
            <div className="min-w-0">
              <p className={`text-xs font-bold font-sans ${activeStep === idx ? 'text-indigo-600' : 'text-slate-700'}`}>
                {step.title}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5 leading-normal truncate">
                {step.desc}
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function BarcodeScanner({ onScan, onClose }) {
  const scannerRef = React.useRef(null);
  const [activeStep, setActiveStep] = React.useState(0);

  // Auto-rotate alignment guides every 4 seconds
  React.useEffect(() => {
    const timer = setInterval(() => {
      setActiveStep((prev) => (prev + 1) % 3);
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  React.useEffect(() => {
    // Initialize the scanner
    const scanner = new Html5QrcodeScanner(
      "reader",
      { 
        fps: 20, 
        qrbox: (viewfinderWidth, viewfinderHeight) => {
          // Responsive qrbox: optimized to read barcodes instantly
          const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
          return {
            width: viewfinderWidth * 0.85,
            height: viewfinderHeight * 0.45
          };
        },
        aspectRatio: 1.0,
        experimentalFeatures: {
          useBarCodeDetectorIfSupported: true
        },
        formatsToSupport: [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.ITF,
          Html5QrcodeSupportedFormats.DATA_MATRIX
        ]
      },
      /* verbose= */ false
    );

    scanner.render(
      (decodedText) => {
        // Play scan success sound if enabled (default true)
        const isBeepEnabled = localStorage.getItem('scan_beep_enabled') !== 'false';
        if (isBeepEnabled) {
          try {
            const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
            if (AudioCtxClass) {
              const audioCtx = new AudioCtxClass();
              const oscillator = audioCtx.createOscillator();
              const gainNode = audioCtx.createGain();

              oscillator.type = "sine";
              oscillator.frequency.setValueAtTime(1100, audioCtx.currentTime); // 1.1kHz crisp clear scan frequency

              gainNode.gain.setValueAtTime(0.12, audioCtx.currentTime);
              gainNode.gain.exponentialRampToValueAtTime(0.005, audioCtx.currentTime + 0.1);

              oscillator.connect(gainNode);
              gainNode.connect(audioCtx.destination);

              oscillator.start();
              oscillator.stop(audioCtx.currentTime + 0.1);
            }
          } catch (err) {
            console.warn("[BarcodeScanner] AudioContext play failed or was blocked:", err);
          }
        }
        
        onScan(decodedText);
        scanner.clear(); // Stop scanning once we get a result
      },
      (errorMessage) => {
        // Silencing the "NotFoundException" as it's normal to not find a code in every frame
      }
    );

    scannerRef.current = scanner;

    return () => {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(err => console.error("Failed to clear scanner", err));
      }
    };
  }, [onScan]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-md">
      {/* Inline styles for custom premium vector alignment animations */}
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes laserRotate {
          0%, 100% {
            transform: translateY(-20px) rotate(-6deg);
            background-color: #ef4444;
            box-shadow: 0 0 10px #ef4444;
          }
          50% {
            transform: translateY(20px) rotate(6deg);
            background-color: #ef4444;
            box-shadow: 0 0 10px #ef4444;
          }
          40%, 60% {
            transform: translateY(0px) rotate(0deg);
            background-color: #10b981;
            box-shadow: 0 0 12px #10b981;
          }
        }
        @keyframes glareSweep {
          0% { transform: translateX(-100%) translateY(-100%) rotate(45deg); opacity: 0; }
          25% { opacity: 0.6; }
          75% { opacity: 0.6; }
          100% { transform: translateX(100%) translateY(100%) rotate(45deg); opacity: 0; }
        }
      `}} />

      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden animate-in fade-in zoom-in duration-200">
        {/* Header container */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-indigo-600 text-white">
          <div className="flex items-center gap-2">
            <Camera size={20} className="animate-pulse" />
            <h3 className="font-bold tracking-tight">Smart Scanner Terminal</h3>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-lg transition-colors cursor-pointer" aria-label="Close Scanner">
            <X size={20} />
          </button>
        </div>
        
        {/* Responsive grid splitting live preview and beautiful animated guide */}
        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Active Reader Column (7/12) */}
          <div className="p-6 md:col-span-7 flex flex-col justify-between border-b md:border-b-0 md:border-r border-slate-100">
            <div>
              <div id="reader" className="overflow-hidden rounded-xl bg-slate-50 border-2 border-dashed border-slate-200 min-h-[300px]"></div>
            </div>
            
            <div className="mt-5 text-center">
              <p className="text-slate-600 font-medium text-sm">
                Target code in center
              </p>
              <p className="text-[10px] text-slate-400 mt-1 uppercase font-extrabold tracking-wider bg-slate-100 py-1 px-3 rounded-full inline-block">
                Auto-Detects: EAN • UPC • CODE 128 • ITF • QR
              </p>
            </div>
          </div>
          
          {/* Visual Alignment Animation Guide Column (5/12) */}
          <div className="md:col-span-5 bg-slate-50/50">
            <ScanGuideAnimation activeStep={activeStep} setActiveStep={setActiveStep} />
          </div>
        </div>
        
        {/* Footer controls */}
        <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button 
            onClick={onClose}
            className="px-6 py-2 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold hover:bg-slate-50 transition-all text-sm shadow-xs cursor-pointer active:scale-95"
          >
            Close Terminal
          </button>
        </div>
      </div>
    </div>
  );
}
