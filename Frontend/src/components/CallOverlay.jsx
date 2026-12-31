import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  IoCall,
  IoMic,
  IoMicOff,
  IoVideocam,
  IoVideocamOff,
} from "react-icons/io5";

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
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState({
    remote: false,
    local: false,
  });
  const hasRemoteVideo = remoteStream?.getVideoTracks().some(
    (track) => track.readyState === "live",
  );
  const hasLocalVideo = localStream?.getVideoTracks().some(
    (track) => track.readyState === "live",
  );

  useLayoutEffect(() => {
    const remoteVideo = remoteVideoRef.current;
    const localVideo = localVideoRef.current;
    if (remoteVideo) {
      remoteVideo.srcObject = remoteStream;
    }
    if (localVideo) {
      localVideo.srcObject = localStream;
    }

    const playVideo = async (video, stream) => {
      if (!stream) {
        return true;
      }
      if (!video) {
        return false;
      }
      try {
        if (video.srcObject !== stream) {
          video.srcObject = stream;
        }
        await video.play();
        return true;
      } catch (error) {
        if (error?.name !== "NotAllowedError") {
          console.error("Could not play call video:", error);
        }
        return false;
      }
    };

    Promise.all([
      playVideo(remoteVideo, remoteStream),
      playVideo(localVideo, localStream),
    ]).then(([remotePlaying, localPlaying]) => {
      setVideoPlaying({ remote: remotePlaying, local: localPlaying });
    });
  }, [incomingOffer, localStream, remoteStream]);

  useEffect(() => {
    const audio = remoteAudioRef.current;
    if (!audio) {
      return;
    }
    audio.srcObject = remoteStream;
    if (!remoteStream) {
      setAudioPlaybackBlocked(false);
      return;
    }

    audio.play().then(
      () => setAudioPlaybackBlocked(false),
      (error) => {
        if (error?.name === "NotAllowedError") {
          setAudioPlaybackBlocked(true);
        } else {
          console.error("Could not play call audio:", error);
        }
      },
    );
  }, [incomingOffer, remoteStream]);

  const resumeVideoPlayback = useCallback(() => {
    Promise.all(
      [
        [remoteVideoRef.current, remoteStream],
        [localVideoRef.current, localStream],
      ].map(([video, stream]) => {
        if (video && stream && video.srcObject !== stream) {
          video.srcObject = stream;
        }
        return video?.play().then(
          () => true,
          (error) => {
            console.error("Could not play call video:", error);
            return false;
          },
        ) ?? Promise.resolve(!stream);
      }),
    ).then(([remotePlaying, localPlaying]) => {
      setVideoPlaying({
        remote: Boolean(remoteStream) && remotePlaying,
        local: Boolean(localStream) && localPlaying,
      });
    });
  }, [localStream, remoteStream]);

  const enableAudioPlayback = useCallback(() => {
    const audio = remoteAudioRef.current;
    if (!audio) {
      return;
    }
    audio.play().then(
      () => setAudioPlaybackBlocked(false),
      (error) => {
        console.error("Could not play call audio:", error);
        setAudioPlaybackBlocked(true);
      },
    );
  }, []);

  const handleAnswer = async () => {
    try {
      await answerCall();
    } catch (error) {
      onError(error);
    }
  };

  const title = callMediaType === "audio" ? "Audio call" : "Video call";
  const needsVideoResume =
    (hasRemoteVideo && !videoPlaying.remote) ||
    (hasLocalVideo && !videoPlaying.local);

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
        <audio ref={remoteAudioRef} autoPlay />
        {callMediaType === "audio" ? (
          <>
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="flex h-28 w-28 items-center justify-center rounded-full bg-slate-700 text-4xl font-semibold">
                {(callerName || "W").charAt(0).toUpperCase()}
              </div>
              <p className="text-lg text-white/80">
                {remoteStream ? "Audio connected" : "Waiting for the other person..."}
              </p>
            </div>
          </>
        ) : (
          <>
            <video
              ref={remoteVideoRef}
              autoPlay
              muted
              playsInline
              onPlaying={() =>
                setVideoPlaying((playing) => ({ ...playing, remote: true }))
              }
              onPause={() =>
                setVideoPlaying((playing) => ({ ...playing, remote: false }))
              }
              className="h-full w-full object-contain"
            />
            {!hasRemoteVideo && (
              <p className="absolute inset-x-4 top-1/2 -translate-y-1/2 rounded-xl bg-black/65 px-5 py-4 text-center text-white/90">
                Waiting for the other person&apos;s video track...
              </p>
            )}
            {needsVideoResume && (
              <button
                type="button"
                onClick={resumeVideoPlayback}
                className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-xl bg-primary-600 px-5 py-3 font-medium text-white shadow-lg"
              >
                Resume video
              </button>
            )}
          </>
        )}

        {callMediaType === "video" && (
          <>
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              onPlaying={() =>
                setVideoPlaying((playing) => ({ ...playing, local: true }))
              }
              onPause={() =>
                setVideoPlaying((playing) => ({ ...playing, local: false }))
              }
              className="absolute bottom-24 right-5 z-10 h-36 w-28 rounded-xl border border-white/30 bg-slate-800 object-cover shadow-xl sm:bottom-8 sm:right-8 sm:h-52 sm:w-40"
            />
            {!hasLocalVideo && localStream && (
              <p className="absolute bottom-64 right-5 z-10 max-w-40 rounded bg-black/70 px-2 py-1 text-xs text-white sm:bottom-64 sm:right-8">
                No local video track
              </p>
            )}
          </>
        )}
      </main>

      <footer className="flex items-center justify-center gap-3 bg-slate-950 px-4 py-6">
        {audioPlaybackBlocked && (
          <button
            type="button"
            onClick={enableAudioPlayback}
            className="rounded-full bg-primary-600 px-4 py-3 font-medium transition hover:bg-primary-700"
          >
            Tap to enable audio
          </button>
        )}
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
