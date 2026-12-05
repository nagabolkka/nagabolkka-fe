import { useEffect } from "react";
import FloatingIsland from "../common/Island/FloatingIsland";
import { getIsland, litCount } from "../../constants/islands";

const DIFFICULTY_CHIP = {
  EASY: { label: "쉬움", bg: "#E5F4E4", fg: "#2E8B57" },
  NORMAL: { label: "보통", bg: "#EAF2FD", fg: "#3E7BE0" },
  CHALLENGE: { label: "도전", bg: "#F3EAFB", fg: "#7B4FB8" },
};

const isPassed = (status) => status === "PASSED" || status === "COMPLETED";

// 마음 군도 섬 미리보기 시트 (아침 하늘)
// preview : GET /api/regions/{stageNo}/preview 응답 · null 이면 불러오는 중
export default function IslandPreviewSheet({
  stageNo,
  preview,
  error = false,
  onClose,
  onGoHome,
  onRevisit,
}) {
  const island = getIsland(stageNo);

  // 시트가 열려 있는 동안 뒤 화면 스크롤 막기
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const locked = preview?.status === "LOCKED";
  const passed = preview && isPassed(preview.status);
  const current = preview?.current;
  const lit = !preview
    ? 0
    : passed
      ? 5
      : current
        ? litCount(preview.restoration)
        : 0;
  const prevIsland = preview?.unlockFrom
    ? getIsland(preview.unlockFrom.stageNo)
    : null;
  const needMore = preview?.unlockFrom ? 5 - preview.unlockFrom.lit : 0;

  const kicker = current ? "NOW BOARDING" : locked ? "NEXT ISLAND" : "VISITED";
  const chip = current
    ? { text: "지금 여기", cls: "bg-navy text-brass" }
    : locked
      ? { text: "🔒 안개 속", cls: "bg-white/80 text-mute" }
      : { text: "다녀온 섬", cls: "bg-white/80 text-navy" };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-navy-deep/45 animate-dim-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${island.name} 미리보기`}
        className="relative w-full rounded-t-[28px] bg-gradient-to-b from-[#DCEBFB] to-[#F5F9FE] px-6 pb-7 pt-3 shadow-[0_-8px_30px_rgba(14,22,54,0.25)] animate-sheet-up will-change-transform"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 누른 섬이 시트 위로 살짝 튀어나옴 */}
        <div className="pointer-events-none absolute -top-20 right-3">
          <FloatingIsland
            stageNo={stageNo}
            lit={locked ? -1 : lit}
            locked={locked}
            size={120}
          />
        </div>

        <div className="mx-auto h-1 w-10 rounded-full bg-[#B9CBE6]" />

        <p
          className="mt-4 font-mono text-[10px] font-bold tracking-[0.1em]"
          style={{ color: island.dark }}
        >
          {kicker} · {String(stageNo).padStart(2, "0")} · {island.code}
        </p>
        <div className="mt-1 flex items-center gap-2">
          <h2 className="font-serif text-[26px] font-bold text-navy">
            {island.name}
          </h2>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${chip.cls}`}
          >
            {chip.text}
          </span>
        </div>
        <p className="mt-1 break-keep text-[13px] text-mute">
          {preview
            ? `${preview.realLabel} · ${island.power}을 기르는 섬이에요.`
            : " "}
        </p>

        {!preview ? (
          <p className="py-16 text-center text-[13px] text-mute">
            {error
              ? "섬 정보를 불러오지 못했어요. 잠시 후 다시 눌러 주세요."
              : "안개 너머를 살펴보는 중..."}
          </p>
        ) : (
          <>
            {/* 불빛 · 열리는 조건 */}
            <div className="mt-4 flex items-center justify-between rounded-2xl border border-[#CFE0F5] bg-white px-4 py-3">
              <div>
                <p className="text-[11px] font-bold text-mute">
                  {locked ? "열리는 조건" : "섬의 불빛"}
                </p>
                <p className="mt-0.5 text-[13px] font-bold text-navy">
                  {locked
                    ? prevIsland
                      ? `${prevIsland.name} 불빛 5개 중 ${preview.unlockFrom.lit}개`
                      : "앞 섬부터 차례로 열려요"
                    : current
                      ? `${lit} / 5 · ${5 - lit}번 더 다녀오면 다음 섬`
                      : "5 / 5 · 불빛을 모두 켰어요"}
                </p>
              </div>
              <div className="flex gap-1.5">
                {[0, 1, 2, 3, 4].map((i) => {
                  const on = locked
                    ? i < (preview.unlockFrom?.lit ?? 0)
                    : i < lit;
                  return (
                    <span
                      key={i}
                      className={`h-3.5 w-3.5 rounded-full ${on ? "bg-[#F2C66D]" : "bg-[#D6E4F5]"}`}
                    />
                  );
                })}
              </div>
            </div>

            {/* 탑승권 예시 */}
            <div className="mt-4 flex items-baseline gap-2">
              <h3 className="text-sm font-bold text-navy">
                이 섬에서 받을 수 있는 탑승권
              </h3>
              <span className="text-[11px] text-mute">예시</span>
            </div>
            <ul className="mt-2 space-y-2">
              {preview.missions.map((mission) => {
                const d = DIFFICULTY_CHIP[mission.difficulty];
                return (
                  <li
                    key={mission.difficulty}
                    className="flex items-center gap-3 rounded-xl border border-[#D6E4F5] bg-white px-3 py-2.5"
                  >
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                      style={{ backgroundColor: d.bg, color: d.fg }}
                    >
                      {d.label}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-bold text-navy">
                        {mission.title}
                      </p>
                      <p className="text-[11px] text-mute">
                        {mission.placeName} · {mission.estMinutes}분
                      </p>
                    </div>
                    {mission.done && (
                      <span className="text-[13px] font-bold text-[#2E8B57]">
                        ✓
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>

            {/* 도장 5칸 */}
            <h3 className="mt-4 text-sm font-bold text-navy">
              모을 수 있는 도장 {preview.foundCount} / {preview.stamps.length}
            </h3>
            <ul className="mt-2 flex gap-3">
              {preview.stamps.map((stamp) => (
                <li
                  key={stamp.slotNo}
                  className={`flex h-[52px] w-[52px] items-center justify-center rounded-full text-center ${
                    stamp.found
                      ? "border-[3px] bg-white"
                      : "border-[1.5px] border-dashed border-[#B9CBE6] bg-[#E8F0FA]"
                  }`}
                  style={
                    stamp.found ? { borderColor: island.color } : undefined
                  }
                >
                  <span
                    className={
                      stamp.found
                        ? "text-[11px] font-bold"
                        : "text-base font-bold text-[#A9B6E0]"
                    }
                    style={stamp.found ? { color: island.dark } : undefined}
                  >
                    {stamp.found && stamp.name
                      ? stamp.name.replace(" 조각", "")
                      : "?"}
                  </span>
                </li>
              ))}
            </ul>

            {/* 버튼 */}
            {current ? (
              <button
                type="button"
                onClick={onGoHome}
                className="mt-6 w-full rounded-2xl bg-navy py-4 text-[15px] font-bold text-white cursor-pointer"
              >
                오늘의 탑승권 보러 가기
              </button>
            ) : locked ? (
              <button
                type="button"
                disabled
                className="mt-6 w-full rounded-2xl bg-[#D6E4F5] py-4 text-[15px] font-bold text-mute"
              >
                {prevIsland
                  ? `${prevIsland.name} 불빛 ${needMore}개 더 모으면 열려요`
                  : "앞 섬을 먼저 밝혀 주세요"}
              </button>
            ) : (
              <button
                type="button"
                onClick={onRevisit}
                className="mt-6 w-full rounded-2xl bg-navy py-4 text-[15px] font-bold text-white cursor-pointer"
              >
                이 섬 미션 도전하기
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
