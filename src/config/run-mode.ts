/**
 * `pnpm dry-run`(= `--dry-run`): 외부 소스 조회와 DB 읽기는 실제로 하고, 쓰기는 전부 건너뛴다.
 *
 * 건너뛰는 것: DB 쓰기(실거래·KB 시세·매물 스냅샷·토지거래허가), 직전 실행 기록(.cache/last-run),
 * data/latest.json 갱신과 커밋·푸시. 매물 스냅샷을 쓰지 않아야 다음 실제 실행에서 신규·삭제 매물이
 * 그대로 잡히고, 직전 실행 기록을 쓰지 않아야 "(+N)"이 직전 실제 실행 기준으로 유지된다.
 */
export const DRY_RUN = process.argv.includes("--dry-run");
