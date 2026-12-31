import { useEffect, useRef } from "react";
import { IoCall, IoMic, IoMicOff, IoVideocam, IoVideocamOff } from "react-icons/io5";

const CallOverlay = ({
  incomingOffer,
  callerName,
  callMediaType,
  callStatus,
  callError,
  localStream,
  remoteStream,
  isMuted,
  isCameraEnabled,
  answerCall,
  rejectCall,
  endCall,
  toggleMute,
  toggleCamera,
  onError,
}) => {
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const localVideoRef = useRef(null);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  const handleAnswer = async () => {
    try {
      await answerCall();
    } catch (error) {
      onError(error);
    }
  };

  const title = callMediaType === "audio" ? "Audio call" : "Video call";

  if (incomingOffer) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="incoming-call-title"
          className="w-full max-w-sm rounded-2xl border border-neutral-bg-300 bg-neutral-bg-50 p-6 shadow-2xl dark:border-dark-bg-300 dark:bg-dark-bg-100"
        >
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary-100 text-primary-600 dark:bg-dark-bg-200 dark:text-primary-300">
            {callMediaType === "audio" ? (
              <IoCall className="h-7 w-7" />
            ) : (
              <IoVideocam className="h-7 w-7" />
            )}
          </div>
          <h2
            id="incoming-call-title"
            className="text-center text-xl font-semibold text-text-primary dark:text-dark-text-primary"
          >
            Incoming {title.toLowerCase()}
          </h2>
          <p className="mt-2 text-center text-text-secondary dark:text-dark-text-secondary">
            {callerName ? `${callerName} is calling` : "Someone is calling"}
          </p>
          {callError && (
            <p role="alert" className="mt-4 text-center text-sm text-red-600 dark:text-red-400">
              {callError}
            </p>
          )}
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={rejectCall}
              className="flex-1 rounded-xl bg-red-600 px-4 py-3 font-medium text-white transition hover:bg-red-700"
            >
              Decline
            </button>
            <button
              type="button"
              onClick={handleAnswer}
              disabled={!navigator.mediaDevices?.getUserMedia}
              className="flex-1 rounded-xl bg-secondary-600 px-4 py-3 font-medium text-white transition hover:bg-secondary-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Answer
            </button>
          </div>
          {!navigator.mediaDevices?.getUserMedia && (
            <p className="mt-3 text-center text-xs text-text-secondary dark:text-dark-text-secondary">
              Camera and microphone access requires a supported browser and secure connection.
            </p>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white">
      <header className="absolute inset-x-0 top-0 z-10 flex items-center justify-between bg-linear-to-b from-black/60 to-transparent px-5 py-5">
        <div>
          <p className="font-semibold">{callerName || "WaveLine call"}</p>
          <p className="text-sm text-white/70">
            {title} · {callStatus === "connected" ? "Connected" : callStatus === "reconnecting" ? "Reconnecting..." : "Connecting..."}
          </p>
        </div>
        {callError && (
          <p role="alert" className="max-w-xs text-right text-sm text-red-300">
            {callError}
          </p>
        )}
      </header>

      <main className="relative flex min-h-0 flex-1 items-center justify-center bg-slate-900">
        {callMediaType === "audio" ? (
          <>
            <audio ref={remoteAudioRef} autoPlay />
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="flex h-28 w-28 items-center justify-center rounded-full bg-slate-700 text-4xl font-semibold">
                {(callerName || "W").charAt(0).toUpperCase()}
              </div>
              <p className="text-lg text-white/80">
                {remoteStream ? "Audio connected" : "Waiting for the other person..."}
              </p>
            </div>
          </>
        ) : remoteStream ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="h-full w-full object-contain"
          />
        ) : (
          <p className="px-6 text-center text-white/70">
            Waiting for the other person to join...
          </p>
        )}

        {callMediaType === "video" && localStream && (
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="absolute bottom-24 right-5 z-10 h-36 w-28 rounded-xl border border-white/30 bg-slate-800 object-cover shadow-xl sm:bottom-8 sm:right-8 sm:h-52 sm:w-40"
          />
        )}
      </main>

      <footer className="flex items-center justify-center gap-3 bg-slate-950 px-4 py-6">
        <button
          type="button"
          onClick={toggleMute}
          aria-label={isMuted ? "Unmute microphone" : "Mute microphone"}
          className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 transition hover:bg-white/25"
        >
          {isMuted ? <IoMicOff className="h-5 w-5" /> : <IoMic className="h-5 w-5" />}
        </button>
        {callMediaType === "video" && (
          <button
            type="button"
            onClick={toggleCamera}
            aria-label={isCameraEnabled ? "Turn camera off" : "Turn camera on"}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 transition hover:bg-white/25"
          >
            {isCameraEnabled ? (
              <IoVideocam className="h-5 w-5" />
            ) : (
              <IoVideocamOff className="h-5 w-5" />
            )}
          </button>
        )}
        <button
          type="button"
          onClick={endCall}
          className="rounded-full bg-red-600 px-6 py-3 font-medium transition hover:bg-red-700"
        >
          End call
        </button>
      </footer>
    </div>
  );
};

export default CallOverlay;
