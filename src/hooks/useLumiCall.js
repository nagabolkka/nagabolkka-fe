import { useCallback, useEffect, useRef, useState } from "react";
import { checkCallCrisis, endQuestCall, startQuestCall } from "../api/quests";

const REALTIME_CALLS_URL = "https://api.openai.com/v1/realtime/calls";
const MAX_LINES = 6;
const CRISIS_TEXT_MAX = 300; // 서버 검사 한도

// 루미 동행 통화 : 브라우저 ↔ OpenAI Realtime 을 WebRTC 로 직접 연결 (음성은 우리 서버를 안 거침)
// status : idle 대기 · connecting 연결 중 · live 통화 중 · ended 끝 · error 실패
// onCrisis : 내 말에서 위기 표현이 감지되면 (통화는 이미 끊긴 뒤) 부름 → 화면이 도움 받기로 이동
export default function useLumiCall({ onCrisis } = {}) {
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState(null); // MIC_DENIED · CALL_UNAVAILABLE · QUEST_ALREADY_DONE · NETWORK
  const [lines, setLines] = useState([]); // { who: "lumi" | "me", text }
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [maxSeconds, setMaxSeconds] = useState(600);
  const ref = useRef({}); // pc · dc · mic · audio · wakeLock · timer
  const liveRef = useRef(false); // 연결된 통화가 있는지 (끝 기록을 한 번만 보내려고)
  const onCrisisRef = useRef(onCrisis);
  useEffect(() => {
    onCrisisRef.current = onCrisis;
  });

  const cleanup = useCallback(() => {
    const r = ref.current;
    clearInterval(r.timer);
    r.dc?.close();
    r.pc?.getSenders().forEach((sender) => sender.track?.stop());
    r.pc?.close();
    r.mic?.getTracks().forEach((track) => track.stop());
    if (r.audio) r.audio.srcObject = null;
    r.wakeLock?.release().catch(() => {});
    ref.current = {};
    setSpeaking(false);
  }, []);

  // 스스로 끝낸 통화만 서버에 기록 → 오늘은 다시 통화 X
  // (위기 감지 · 연결 실패 · 도움 받기 · 착륙으로 끝난 통화는 기록 안 함 → 다시 걸 수 있음)
  const markEnded = useCallback(() => {
    if (!liveRef.current) return;
    liveRef.current = false;
    endQuestCall().catch(() => {}); // 실패해도 화면은 그대로 떠남
  }, []);

  // markUsed false : 도움 받기 · 착륙 (오늘 다시 통화할 수 있게 남김)
  const stop = useCallback(
    ({ markUsed = true } = {}) => {
      if (markUsed) markEnded();
      else liveRef.current = false;
      cleanup();
      setStatus((s) => (s === "error" ? s : "ended"));
    },
    [cleanup, markEnded],
  );

  // 내 말 자막 → 위기 확인 (통화를 멈추지 않고 뒤에서) → 위기면 바로 끊고 도움 받기로
  const checkCrisis = useCallback(
    (text) => {
      checkCallCrisis(text.slice(0, CRISIS_TEXT_MAX))
        .then((result) => {
          if (!result?.crisisDetected || !ref.current.pc) return; // 이미 끊은 통화면 무시
          liveRef.current = false; // 위기로 끊긴 통화는 오늘 다시 걸 수 있게 기록 안 함
          cleanup();
          setStatus("ended");
          onCrisisRef.current?.();
        })
        .catch(() => {}); // 확인 실패해도 통화는 그대로 (화면에 도움 받기 버튼은 늘 있음)
    },
    [cleanup],
  );

  // 서버 이벤트 : 루미 말 자막 · 내 말 자막 · 말하는 중
  const handleEvent = useCallback((event) => {
    let data;
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }
    const addLine = (who, text) => {
      const clean = text?.trim();
      if (clean) setLines((prev) => [...prev, { who, text: clean }].slice(-MAX_LINES));
    };
    switch (data.type) {
      case "response.output_audio_transcript.done":
        addLine("lumi", data.transcript);
        break;
      case "conversation.item.input_audio_transcription.completed": {
        addLine("me", data.transcript);
        const text = data.transcript?.trim();
        if (text && text.length >= 2) checkCrisis(text);
        break;
      }
      case "output_audio_buffer.started":
        setSpeaking(true);
        break;
      case "output_audio_buffer.stopped":
      case "output_audio_buffer.cleared":
        setSpeaking(false);
        break;
      default:
    }
  }, [checkCrisis]);

  // 버튼을 눌렀을 때 시작 (아이폰은 사용자 동작 안에서 마이크 · 소리를 열어야 함)
  const start = useCallback(async () => {
    if (ref.current.pc) return;
    setStatus("connecting");
    setError(null);
    setLines([]);
    setSeconds(0);

    // 소리 재생 요소는 탭한 순간에 만들어 둠 (자동 재생 막힘 방지)
    const audio = new Audio();
    audio.autoplay = true;
    ref.current.audio = audio;

    let mic;
    try {
      mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      cleanup();
      setError("MIC_DENIED");
      setStatus("error");
      return;
    }
    ref.current.mic = mic;

    try {
      const call = await startQuestCall();
      setMaxSeconds(call.maxSeconds ?? 600);

      const pc = new RTCPeerConnection();
      ref.current.pc = pc;
      pc.ontrack = (e) => {
        audio.srcObject = e.streams[0];
        audio.play().catch(() => {});
      };
      pc.onconnectionstatechange = () => {
        if (["failed", "disconnected"].includes(pc.connectionState)) {
          liveRef.current = false; // 연결이 끊긴 건 다시 걸 수 있게
          cleanup();
          setError("NETWORK");
          setStatus("error");
        }
      };
      mic.getTracks().forEach((track) => pc.addTrack(track, mic));

      const dc = pc.createDataChannel("oai-events");
      ref.current.dc = dc;
      dc.onmessage = handleEvent;
      // 연결되면 루미가 먼저 말 걸기
      dc.onopen = () => dc.send(JSON.stringify({ type: "response.create" }));

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const res = await fetch(REALTIME_CALLS_URL, {
        method: "POST",
        body: offer.sdp,
        headers: { Authorization: `Bearer ${call.clientSecret}`, "Content-Type": "application/sdp" },
      });
      if (!res.ok) throw new Error(`realtime ${res.status}`);
      await pc.setRemoteDescription({ type: "answer", sdp: await res.text() });

      // 통화 중 화면 꺼짐 방지 (지원하는 브라우저만)
      ref.current.wakeLock = await navigator.wakeLock?.request("screen").catch(() => null);

      const startedAt = Date.now();
      const limit = call.maxSeconds ?? 600;
      ref.current.timer = setInterval(() => {
        const passed = Math.floor((Date.now() - startedAt) / 1000);
        setSeconds(passed);
        if (passed >= limit) {
          markEnded(); // 10분 다 씀 → 오늘 통화 끝
          cleanup();
          setStatus("ended");
        }
      }, 1000);
      liveRef.current = true;
      setStatus("live");
    } catch (e) {
      cleanup();
      setError(e.response?.data?.code ?? "NETWORK");
      setStatus("error");
    }
  }, [cleanup, handleEvent, markEnded]);

  const toggleMute = () => {
    const next = !muted;
    ref.current.mic?.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
    setMuted(next);
  };

  // 화면을 떠나면 (뒤로 가기 포함) 통화 종료 · 통화 중이었으면 오늘 통화 끝으로 기록
  useEffect(
    () => () => {
      markEnded();
      cleanup();
    },
    [cleanup, markEnded],
  );

  return { status, error, lines, speaking, muted, seconds, maxSeconds, start, stop, toggleMute };
}