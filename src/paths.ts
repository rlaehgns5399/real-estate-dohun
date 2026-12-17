import { resolve } from "node:path";

/** 커밋 대상 데이터 파일 — 이 파일 변경이 GitHub Actions 배포를 트리거한다 */
export const DATA_FILE = resolve(process.cwd(), "data/latest.json");

/** 직전 실행 기록 — 로컬 전용(gitignore), 콘솔의 "(+N)" 변화 표시에 쓴다 (utils/last-run.ts) */
export const LAST_RUN_DIR = resolve(process.cwd(), ".cache/last-run");
