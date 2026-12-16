'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Phone,
  Play,
  RotateCcw,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';

type CompareMode = 'after' | 'before';
type LookupScenario = 'cbe' | 'telebirr' | 'bank';

interface ScenarioConfig {
  id: LookupScenario;
  label: string;
  ussdCode: string;
  promptTitle: string;
  defaultInput: string;
  resolvedName: string;
  confirmMessage: (target: string, name: string) => string;
  telecomScreens: string[];
}

const SCENARIOS: Record<LookupScenario, ScenarioConfig> = {
  cbe: {
    id: 'cbe',
    label: 'CBE Account (*847#)',
    ussdCode: '*847#',
    promptTitle: 'Enter CBE Bank Account',
    defaultInput: '1000402251402',
    resolvedName: 'ABEL TESFAYE KEBEDE',
    confirmMessage: (target, name) =>
      `AccountName : ${name}\nBank Account : ${target}\n1 OK\n0 Cancel`,
    telecomScreens: [
      'USSD code running...',
      '*847# Main Menu\n1. Send Money\n2. Withdraw...',
      'AccountName : ABEL TESFAYE KEBEDE\nBank Account : 1000402251402\n1 OK  0 Cancel',
    ],
  },
  telebirr: {
    id: 'telebirr',
    label: 'Telebirr (*127#)',
    ussdCode: '*127#',
    promptTitle: 'Enter Telebirr Phone Number',
    defaultInput: '0912345678',
    resolvedName: 'MERON ALEMU TADESSE',
    confirmMessage: (target, name) =>
      `ለ : ${name}\nስ.ቁ : ${target}\nየገንዘብ መጠን`,
    telecomScreens: [
      'USSD code running...',
      '1. To Telebirr\n2. To Bank...',
      'ለ 0912345678 - MERON ALEMU TADESSE\nእባክዎ ያረጋግጡ\n1. አዎ  0. ሰርዝ',
    ],
  },
  bank: {
    id: 'bank',
    label: 'Other Bank (*733#)',
    ussdCode: '*733#',
    promptTitle: 'Enter Awash Bank Account',
    defaultInput: '01320845123400',
    resolvedName: 'DAWIT MEKONNEN',
    confirmMessage: (target, name) =>
      `Bank : Awash Bank\nAccount : ${target}\nName : ${name}\nEnter amount`,
    telecomScreens: [
      'USSD code running...',
      'M-PESA Bank Transfer\nSelect Awash Bank...',
      'ቁጥር: 01320845123400 - DAWIT MEKONNEN\n1. ያረጋግጡ  0. ለመሰረዝ',
    ],
  },
};

const STEP_DETAILS_AFTER = [
  {
    step: 0,
    title: '1. ቁጥር ማስገባት (Ready)',
    amharic:
      'ተጠቃሚው ስልክ ወይም አካውንት ቁጥር አስገብቶ "Send" ለመጫን ተዘጋጅቷል። ኪቦርዱ ክፍት ነው።',
  },
  {
    step: 1,
    title: '2. ኪቦርድ መዝጋት እና ሙሉ ገፅ ፎቶ ማንሳት',
    amharic:
      'መጀመሪያ ኪቦርዱ ይዘጋና (~100ms) ዳያለሩ ሙሉ ስክሪን ይይዛል። ከዚያ የዳያለሩ ገፅ PixelCopy ፎቶ ተነስቶ በላዩ ላይ መጋረጃው ይለጠፋል።',
  },
  {
    step: 2,
    title: '3. ከጀርባ USSD መደወል (ስክሪኑ አይቀየርም)',
    amharic:
      'መጋረጃው 100% ከቆመ በኋላ ብቻ ከጀርባ ትክክለኛው USSD ይደወላል። ትክክለኛው USSD ቢመጣም ከፎቶው ጀርባ ስለሆነ ተጠቃሚው አያየውም።',
  },
  {
    step: 3,
    title: '4. ስሙን አግኝቶ በዳያለሩ ገፅ ላይ መፃፍ',
    amharic:
      'ስሙ ሲገኝ ትክክለኛው USSD ከጀርባ ይዘጋል፤ ዳያለሩ ስሙን ከመጋረጃው ስር በትክክል ይፅፈዋል (~850ms ድረስ መጋረጃው አይነሳም)።',
  },
  {
    step: 4,
    title: '5. ስሙ ከተፃፈ በኋላ መጋረጃውን ማንሳት',
    amharic:
      'ስሙ በዳያለር ገፁ ላይ ሙሉ በሙሉ ከታየ በኋላ ብቻ መጋረጃው ይነሳል። ምንም ብልጭታ የለም።',
  },
];

const STEP_DETAILS_BEFORE = [
  {
    step: 0,
    title: '1. ቁጥር ማስገባት (Ready)',
    amharic: 'ተጠቃሚው ቁጥር አስገብቶ "Send" ይጫናል። ኪቦርዱ ክፍት ነው።',
  },
  {
    step: 1,
    title: '2. ችግር: ኪቦርዱ ሳይዘጋ ፎቶ ይነሳል',
    amharic:
      'ኪቦርዱ ገና ክፍት እያለ ፎቶ ስለሚነሳ ከታች በኩል ግማሹ ስክሪን ጥቁር ይሆናል፤ ከፊት ያለው የግብዓት ሳጥንም አይቀየርም።',
  },
  {
    step: 2,
    title: '3. ችግር: ከጀርባ USSD ይሰራል (ግን ሊቀድም ይችላል)',
    amharic:
      'ሽፋኑ ሙሉ በሙሉ መቆሙ ሳይረጋገጥ ከ70ms በኋላ ACTION_CALL ስለሚደወል አንዳንዴ ትክክለኛው USSD ይታያል።',
  },
  {
    step: 3,
    title: '4. ችግር: ስሙ ሳይታይ መጋረጃው ቀድሞ ይነሳል',
    amharic:
      'onDialerReceiverNameReceived ወዲያው hideLoadingOverlay() ስለሚጠራ ትክክለኛው የስልኩ USSD እየተዘጋ እያለ ስክሪኑ ላይ ብልጭ ይላል።',
  },
  {
    step: 4,
    title: '5. ስሙ ይመጣል (ብልጭታው ካለፈ በኋላ)',
    amharic: 'ከብልጭታው እና ከመንቀጥቀጡ በኋላ ስሙ ይታያል።',
  },
];

export default function DialerUssdPreviewStudio() {
  const [mode, setMode] = useState<CompareMode>('after');
  const [scenarioId, setScenarioId] = useState<LookupScenario>('cbe');
  const [accountInput, setAccountInput] = useState<string>(SCENARIOS.cbe.defaultInput);
  const [step, setStep] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [slowMotion, setSlowMotion] = useState<boolean>(false);
  const [telecomStageIdx, setTelecomStageIdx] = useState<number>(0);
  const timerRefs = useRef<ReturnType<typeof setTimeout>[]>([]);

  const scenario = SCENARIOS[scenarioId];
  const stepList = mode === 'after' ? STEP_DETAILS_AFTER : STEP_DETAILS_BEFORE;
  const activeStepMeta = stepList[step] || stepList[0];

  const clearAllTimers = () => {
    for (const t of timerRefs.current) {
      clearTimeout(t);
    }
    timerRefs.current = [];
  };

  useEffect(() => {
    return () => clearAllTimers();
  }, []);

  const handleSelectScenario = (id: LookupScenario) => {
    clearAllTimers();
    setIsPlaying(false);
    setScenarioId(id);
    setAccountInput(SCENARIOS[id].defaultInput);
    setStep(0);
    setTelecomStageIdx(0);
  };

  const handleSelectMode = (nextMode: CompareMode) => {
    clearAllTimers();
    setIsPlaying(false);
    setMode(nextMode);
    setStep(0);
    setTelecomStageIdx(0);
  };

  const handleReset = () => {
    clearAllTimers();
    setIsPlaying(false);
    setStep(0);
    setTelecomStageIdx(0);
  };

  const runSimulation = () => {
    clearAllTimers();
    setIsPlaying(true);
    setStep(1);
    setTelecomStageIdx(0);

    const mul = slowMotion ? 2.2 : 1;

    const t1 = setTimeout(() => {
      setStep(2);
      setTelecomStageIdx(0);
    }, 650 * mul);

    const t2 = setTimeout(() => {
      setTelecomStageIdx(1);
    }, 1350 * mul);

    const t3 = setTimeout(() => {
      setTelecomStageIdx(2);
    }, 2050 * mul);

    const t4 = setTimeout(() => {
      setStep(3);
    }, 2800 * mul);

    const t5 = setTimeout(() => {
      setStep(4);
      setIsPlaying(false);
    }, 3900 * mul);

    timerRefs.current.push(t1, t2, t3, t4, t5);
  };

  // Visual states derived from (mode, step)
  const keyboardVisible = step === 0;
  const isOverlayActive =
    mode === 'after'
      ? step >= 1 && step <= 3
      : step >= 1 && step <= 2; // In "before" mode, overlay drops early at step 3!

  const showBeforeBlackKeyboardGap = mode === 'before' && (step === 1 || step === 2);
  const showBeforeTelecomFlash = mode === 'before' && step === 3;
  const showNameInDialer =
    mode === 'after' ? step >= 3 : step >= 4;
  const telecomActiveBehind = step === 2 || step === 3;
  const cleanTarget = accountInput.trim() || scenario.defaultInput;

  return (
    <div className="h-screen w-full overflow-y-auto bg-[#f5f6f8] text-slate-900">
      <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-8 sm:py-8">
        {/* Top Header */}
        <header className="border-b border-slate-200 pb-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Dialer APK Preview · ዋናው ኮድ ላይ ምንም ለውጥ አልተደረገም (Zero-Risk Simulation)
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Receiver Name ሲፈልግ Dialer ገፁ ብቻ እንዴት እንደሚቆይ
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
                ዋናውን የDialer APK ኮድ ከመንካታችን በፊት፣ «አሁን ያለው ችግር» እና «አዲሱ አሰራር»
                በስልኩ ስክሪን ላይ እንዴት እንደሚታይ እና ከጀርባ USSD እንዴት እንደሚሰራ እዚህ በቀጥታ ማየት ትችላለህ።
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                <button
                  type="button"
                  onClick={() => handleSelectMode('after')}
                  className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    mode === 'after'
                      ? 'bg-[#1976d2] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  አዲሱ አሰራር (Fixed)
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectMode('before')}
                  className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    mode === 'before'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  አሁን ያለው ችግር (Before)
                </button>
              </div>
            </div>
          </div>

          {/* Controls Bar */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-1">
              {(Object.keys(SCENARIOS) as LookupScenario[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectScenario(id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    scenarioId === id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {SCENARIOS[id].label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSlowMotion((v) => !v)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  slowMotion
                    ? 'border-[#1976d2] bg-blue-50 text-[#1976d2]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {slowMotion ? 'ፍጥነት: ቀስ ያለ (Slow 0.4x)' : 'ፍጥነት: መደበኛ (1x)'}
              </button>

              <button
                type="button"
                onClick={runSimulation}
                disabled={isPlaying}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1976d2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1565c0] disabled:opacity-50 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                {isPlaying ? 'በመስራት ላይ...' : 'ሙከራውን አሳይ (Play)'}
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                ዳግም ጀምር
              </button>
            </div>
          </div>
        </header>

        {/* Main 2-Column Interactive Inspection Stage */}
        <div className="mt-7 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          {/* LEFT: What User Sees on Phone Screen */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="mb-3 flex w-full max-w-[330px] items-center justify-between text-xs font-medium text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="h-4 w-4 text-slate-500" />
                ተጠቃሚው የሚያየው ስክሪን (Front Screen)
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {mode === 'after' ? 'Fixed Overlay' : 'Current Bug'}
              </span>
            </div>

            {/* Phone Frame */}
            <div className="relative h-[640px] w-[320px] overflow-hidden rounded-[38px] border-[7px] border-slate-900 bg-[#fcfcfc] shadow-xl">
              {/* Status Bar */}
              <div className="relative z-30 flex h-8 items-center justify-between bg-[#fcfcfc] px-6 text-[11px] font-semibold text-slate-800">
                <span>12:45</span>
                <div className="h-3.5 w-3.5 rounded-full bg-slate-900" />
                <div className="flex items-center gap-1.5 text-[10px]">
                  <span>4G</span>
                  <span>84%</span>
                </div>
              </div>

              {/* Underlying Dialer App Content */}
              <div className="relative flex h-[calc(100%-32px)] flex-col bg-[#fcfcfc]">
                {/* Dialer Header + Recents Background */}
                <div className="flex-1 overflow-hidden px-5 pt-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold text-slate-900">Phone</h2>
                    <Phone className="h-4 w-4 text-slate-500" />
                  </div>

                  <div className="mt-5 text-center">
                    <div className="text-2xl font-normal tracking-wider text-slate-900">
                      {scenario.ussdCode}
                    </div>
                    <div className="mt-1 text-xs text-slate-400">Add to contacts</div>
                  </div>

                  {/* Keypad visual behind modal */}
                  <div className="mt-6 grid grid-cols-3 gap-y-4 text-center opacity-70">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((k) => (
                      <div key={k} className="py-1">
                        <div className="text-xl font-normal text-slate-900">{k}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* One UI USSD Modal Inside Dialer APK */}
                <div
                  className={`absolute inset-0 z-10 flex flex-col justify-end bg-black/25 transition-all duration-200 ${
                    keyboardVisible ? 'pb-[220px]' : 'pb-5'
                  }`}
                >
                  <div className="mx-3 rounded-[26px] bg-white px-5 pt-5 pb-3 shadow-2xl">
                    {mode === 'after' && (step === 1 || step === 2) ? (
                      /* Clean Running Card captured in After mode */
                      <div className="flex items-center justify-between py-2">
                        <div className="flex items-center gap-4">
                          <div className="relative h-6 w-6 animate-spin">
                            <span className="absolute top-0 left-0 h-2 w-2 rounded-full bg-[#1976d2]" />
                            <span className="absolute top-0 right-0 h-2 w-2 rounded-full bg-[#00bfa5]" />
                            <span className="absolute bottom-0 left-0 h-2 w-2 rounded-full bg-[#1976d2]" />
                            <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full bg-[#1976d2]" />
                          </div>
                          <span className="text-[14.5px] font-medium text-slate-900">
                            USSD code running...
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-slate-400">Cancel</span>
                      </div>
                    ) : showNameInDialer ? (
                      /* Resolved Receiver Name inside Dialer APK */
                      <div>
                        <div className="whitespace-pre-line text-[13.5px] font-semibold leading-relaxed text-slate-900">
                          {scenario.confirmMessage(cleanTarget, scenario.resolvedName)}
                        </div>
                        <div className="mt-3 border-b-[1.5px] border-[#1976d2] pb-1 text-sm font-medium text-slate-900">
                          <span className="inline-block h-4 w-0.5 animate-pulse bg-[#1976d2] align-middle" />
                        </div>
                        <div className="mt-3 grid grid-cols-[1fr_1px_1fr] items-center text-center">
                          <button
                            type="button"
                            onClick={handleReset}
                            className="py-2.5 text-sm font-bold text-slate-900 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <div className="h-4 w-px bg-slate-200" />
                          <button
                            type="button"
                            onClick={handleReset}
                            className="py-2.5 text-sm font-bold text-slate-900 cursor-pointer"
                          >
                            Send
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* Step 0 (and Before mode frozen input) */
                      <div>
                        <div className="text-[14px] font-semibold text-slate-900">
                          {scenario.promptTitle}
                        </div>
                        <input
                          type="text"
                          value={accountInput}
                          onChange={(e) => setAccountInput(e.target.value)}
                          disabled={step !== 0}
                          aria-label={scenario.promptTitle}
                          className="mt-3 w-full border-b-[1.5px] border-[#1976d2] bg-transparent pb-1 text-[15px] font-medium text-slate-900 outline-none"
                        />
                        <div className="mt-3 grid grid-cols-[1fr_1px_1fr] items-center text-center">
                          <button
                            type="button"
                            onClick={handleReset}
                            className="py-2.5 text-sm font-bold text-slate-900 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <div className="h-4 w-px bg-slate-200" />
                          <button
                            type="button"
                            onClick={runSimulation}
                            disabled={isPlaying}
                            className="py-2.5 text-sm font-bold text-[#1976d2] hover:bg-blue-50 rounded-xl cursor-pointer disabled:opacity-50"
                          >
                            Send
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Soft Keyboard when visible at Step 0 */}
                {keyboardVisible && (
                  <div className="absolute right-0 bottom-0 left-0 z-20 h-[210px] border-t border-slate-200 bg-[#eceff3] px-2 pt-2 pb-4">
                    <div className="grid grid-cols-3 gap-1.5">
                      {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '⌫'].map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            if (k === '⌫') {
                              setAccountInput((v) => v.slice(0, -1));
                            } else {
                              setAccountInput((v) => v + k);
                            }
                          }}
                          className="h-10 rounded-lg bg-white text-base font-medium text-slate-900 shadow-xs active:bg-slate-200 cursor-pointer"
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* BUG 1 VISUALIZED: Black gap at bottom when Before mode captures WebView resized by keyboard */}
                {showBeforeBlackKeyboardGap && (
                  <div className="absolute right-0 bottom-0 left-0 z-25 flex h-[210px] flex-col items-center justify-center bg-black px-4 text-center">
                    <ShieldAlert className="h-5 w-5 text-amber-400" />
                    <p className="mt-1.5 text-xs font-medium text-amber-200">
                      ኪቦርዱ ሳይዘጋ ፎቶ ስለተነሳ የታችኛው ክፍል ጥቁር ይሆናል
                    </p>
                  </div>
                )}

                {/* BUG 2 VISUALIZED: Real Android Telecom USSD flashes when Before mode drops overlay too early */}
                {showBeforeTelecomFlash && (
                  <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 px-4">
                    <div className="w-full rounded-2xl border-2 border-red-500 bg-white p-5 shadow-2xl">
                      <div className="text-[11px] font-bold text-red-600">
                        ⚠️ ትክክለኛው የስልኩ USSD ታየ! (Overlay ቀድሞ ስለወጣ)
                      </div>
                      <div className="mt-2 whitespace-pre-line text-sm font-medium text-slate-900">
                        {scenario.telecomScreens[2]}
                      </div>
                      <div className="mt-4 flex justify-end gap-4 text-xs font-bold text-slate-600">
                        <span>CANCEL</span>
                        <span>SEND</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Accessibility Overlay Active Indicator Strip (only thin subtle frame border on preview) */}
                {isOverlayActive && (
                  <div className="pointer-events-none absolute inset-0 z-35 rounded-[30px] ring-3 ring-inset ring-[#1976d2]/70">
                    <div className="mx-auto mt-1.5 w-fit rounded-md bg-[#1976d2] px-2.5 py-0.5 text-[10px] font-semibold text-white shadow">
                      Dialer Snapshot Locked (TYPE_ACCESSIBILITY_OVERLAY)
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT: Behind-the-Curtain X-Ray + Step Controls */}
          <div className="lg:col-span-7 space-y-6">
            {/* Interactive Step Selector */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  በየደረጃው ቀስ ብለህ ተመልከት (Step-by-Step)
                </h3>
                <span className="text-xs font-mono text-slate-500">
                  ደረጃ {step + 1} / {stepList.length}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-5 gap-2">
                {stepList.map((item) => (
                  <button
                    key={item.step}
                    type="button"
                    onClick={() => {
                      clearAllTimers();
                      setIsPlaying(false);
                      setStep(item.step);
                      if (item.step === 2) setTelecomStageIdx(1);
                      if (item.step >= 3) setTelecomStageIdx(2);
                    }}
                    className={`rounded-lg border px-2 py-2.5 text-center text-xs font-semibold transition-colors cursor-pointer ${
                      step === item.step
                        ? mode === 'after'
                          ? 'border-[#1976d2] bg-blue-50 text-[#1976d2]'
                          : 'border-amber-600 bg-amber-50 text-amber-800'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    ደረጃ {item.step + 1}
                  </button>
                ))}
              </div>

              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div className="text-sm font-bold text-slate-900">{activeStepMeta.title}</div>
                <p className="mt-1 text-sm leading-relaxed text-slate-700">
                  {activeStepMeta.amharic}
                </p>
              </div>
            </div>

            {/* Behind the Curtain X-Ray View */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Layers className="h-4 w-4 text-[#1976d2]" />
                  ከጀርባ (ከመጋረጃው ስር) የሚሰራው ስራ
                </h3>
                <span className="text-xs font-medium text-slate-500">
                  {telecomActiveBehind ? 'USSD በመስራት ላይ' : 'ተጠናቋል / ዝግጁ'}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Layer 1: Hidden Real Android USSD */}
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>Android Telecom (እውነተኛው USSD)</span>
                    {isOverlayActive ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <EyeOff className="h-3.5 w-3.5" />
                        ተሸፍኗል
                      </span>
                    ) : showBeforeTelecomFlash ? (
                      <span className="inline-flex items-center gap-1 text-red-600">
                        <Eye className="h-3.5 w-3.5" />
                        ታይቷል!
                      </span>
                    ) : (
                      <span className="text-slate-400">ዝግ ነው</span>
                    )}
                  </div>

                  <div className="mt-3 min-h-[96px] rounded-md border border-slate-200 bg-white p-3 font-mono text-xs leading-relaxed text-slate-800 whitespace-pre-line">
                    {step < 2
                      ? 'ገና አልተደወለም (መጀመሪያ የዳያለሩ ፎቶ እስኪቆም ይጠብቃል)'
                      : step === 2
                        ? scenario.telecomScreens[telecomStageIdx]
                        : step === 3
                          ? `${scenario.telecomScreens[2]}\n\n→ ስሙ ተገኘ: ${scenario.resolvedName}\n→ USSD በራሱ ተዘጋ (dismissCarrierDialog)`
                          : 'USSD ተዘግቶ ወደ Dialer ተመልሷል።'}
                  </div>
                </div>

                {/* Layer 2: Overlay & WebView State */}
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>የሽፋን እና የWebView ሁኔታ</span>
                    {isOverlayActive ? (
                      <span className="inline-flex items-center gap-1 text-[#1976d2]">
                        <Lock className="h-3.5 w-3.5" />
                        Overlay ቆሟል
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        WebView ክፍት ነው
                      </span>
                    )}
                  </div>

                  <ul className="mt-3 space-y-2 text-xs text-slate-700">
                    <li className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                      <span>Keyboard</span>
                      <span className="font-semibold">
                        {keyboardVisible ? 'ክፍት (Open)' : 'ተዘግቷል (Hidden)'}
                      </span>
                    </li>
                    <li className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                      <span>Snapshot Overlay</span>
                      <span className="font-semibold">
                        {isOverlayActive ? 'ON (የዳያለር ገፅ)' : 'OFF'}
                      </span>
                    </li>
                    <li className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                      <span>ስሙ Dialer ላይ መፃፉ</span>
                      <span className="font-semibold">
                        {showNameInDialer ? `ተፅፏል (${scenario.resolvedName})` : 'ገና አልተፃፈም'}
                      </span>
                    </li>
                    <li className="flex items-center justify-between">
                      <span>ውጤት</span>
                      <span
                        className={`font-semibold ${
                          mode === 'after' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {mode === 'after'
                          ? 'ትክክለኛው USSD ፈጽሞ አይታይም'
                          : 'ብልጭታ / ጥቁር ክፍተት ይታያል'}
                      </span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            {/* Technical Checklist Summary */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-bold text-slate-900">
                ወደፊት «ስራው» ስትለኝ የማስተካክላቸው 3 ፋይሎች ብቻ
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                አሁን እነዚህ ፋይሎች ምንም አልተነኩም። ስትፈቅድ ብቻ በጥንቃቄ ይስተካከላሉ፦
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-xs font-bold text-slate-900">1. SamsungDialerApp.tsx</div>
                  <p className="mt-1 text-xs text-slate-600">
                    ኪቦርዱን ዘግቶ ስሙ ከመጣ በኋላ (~850ms) ቆይቶ Overlay እንዲያነሳ ማድረግ።
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-xs font-bold text-slate-900">2. MainActivity.java</div>
                  <p className="mt-1 text-xs text-slate-600">
                    WebView size በኪቦርድ እንዳይቆረጥ እና Overlay ሳይቆም እንዳይደውል ማድረግ።
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-xs font-bold text-slate-900">
                    3. DialerUssdAccessibilityService
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Overlay ወዲያውኑ ስክሪኑን ሙሉ ለሙሉ እንዲሸፍን እና ንፁህ እንዲዘጋ ማድረግ።
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
