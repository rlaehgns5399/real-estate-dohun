import "dotenv/config";
import "@/utils/log-colors";
import { DRY_RUN } from "@/config/run-mode";
import { buildPageData } from "@/services/page-data";
import { publishData } from "@/services/publish";
import { runCollection } from "@/services/report";

/**
 * 수집 → data/latest.json 갱신 → 커밋·푸시. `pnpm dry-run`이면 수집(조회)까지만 하고 아무것도 쓰지 않는다.
 * 푸시가 GitHub Actions를 깨워 GitHub Pages를 다시 배포한다.
 *
 * 커밋·푸시를 떼어내고 싶으면 publishData 대신 writeDataFile만 호출하면 된다.
 */
async function main() {
  if (DRY_RUN) {
    console.log(
      "[dry-run] 조회만 합니다 — DB·직전 실행 기록·data/latest.json·git에 쓰지 않습니다.",
    );
  }

  await runCollection();

  if (DRY_RUN) {
    console.log("[dry-run] 발행 단계(페이지 데이터 생성·커밋·푸시) 생략");
    return;
  }

  const data = await buildPageData();
  await publishData(data);
}

main().catch((err) => {
  console.error("치명적 오류:", err);
  process.exit(1);
});
