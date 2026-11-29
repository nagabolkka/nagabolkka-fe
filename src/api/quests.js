import api from "./api";

// 오늘 퀘스트 (없으면 서버가 이때 배정 · 근처 실제 장소)
export async function getTodayQuest(location) {
  const { data } = await api.get("/api/quests/today", { params: location ?? undefined });
  return data;
}

// 오늘 퀘스트 동작 : ACCEPT · SPLIT · CHANGE · SKIP · REVISIT(stageNo) → 바뀐 오늘 퀘스트
// · EASIER · HARDER (난이도 한 단계, 하루 1번) → 바뀐 오늘 퀘스트
export async function actTodayQuest(type, location, extra = {}) {
  const { data } = await api.post(
    "/api/quests/today/actions",
    { type, ...extra },
    { params: location ?? undefined },
  );
  return data;
}

// 오늘 퀘스트 완료 · 기록 → 조각 · 복원도 · 루미 한마디 (위기면 crisisDetected 만)
export async function completeQuest({ mood, reflection, doneSteps }) {
  const { data } = await api.post("/api/quests/today/complete", {
    mood,
    reflection: reflection.trim() || null,
    doneSteps,
  });
  return data;
}
// 루미 동행 통화 : OpenAI Realtime 임시 키 · 최대 통화 시간(초)
export async function startQuestCall() {
  const { data } = await api.post("/api/quests/today/call");
  return data; // { clientSecret, expiresAt, model, maxSeconds }
}

// 통화를 스스로 끝냄 (끊고 돌아가기 · 뒤로 가기 · 10분 종료) → 오늘은 다시 통화 X
export async function endQuestCall() {
  await api.post("/api/quests/today/call/end");
}

// 통화 중 내 말 자막 한 문장 → 위기 표현 확인 (서버는 저장 · 로그 안 함)
export async function checkCallCrisis(text) {
  const { data } = await api.post("/api/quests/today/call/crisis", { text });
  return data; // { crisisDetected }
}