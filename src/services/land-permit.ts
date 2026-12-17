import { fetchPermitRange, matchesParcel, recentWindow } from "@/collectors/land-permit";
import { DRY_RUN } from "@/config/run-mode";
import { supabase } from "@/db/client";
import type { ApartmentItem, LandPermit } from "@/types";
import { loadLastRun, saveLastRun } from "@/utils/last-run";
import { deltaTag } from "@/utils/log-colors";

/** 한 번에 보내는 행 수. 백필은 수천 건이 나올 수 있어 나눠 보낸다. */
const CHUNK = 500;

/** 로그에 찍는 날짜. 조회에 쓴 값과 같은 기준(UTC)이어야 무엇을 물었는지가 정확하다. */
const day = (d: Date) => d.toISOString().slice(0, 10);

function toRow(p: LandPermit) {
  return {
    sgg_cd: p.sggCd,
    acc_year: p.accYear,
    acc_no: p.accNo,
    obj_seqno: p.objSeqno,
    lawd_cd: p.lawdCd,
    bobn: p.bobn,
    bubn: p.bubn,
    address: p.address,
    jimok: p.jimok,
    job_gbn_nm: p.jobGbnNm,
    use_purp: p.usePurp,
    permit_date: p.permitDate,
  };
}

/** 접수 한 건을 가리키는 키 — DB upsert 충돌 키와 같은 조합 */
const permitKey = (p: LandPermit) => `${p.sggCd}-${p.accYear}-${p.accNo}-${p.objSeqno}`;

/** 단지명 → 직전 실행 때 조사 창 안에 있던 "허가" 건의 키 목록 */
type PermitLastRun = Record<string, string[]>;

/** 마이그레이션 전이라 테이블이 없을 때의 안내 */
function isMissingTable(message: string): boolean {
  return /relation .* does not exist|Could not find the table/i.test(message);
}

/**
 * 허가 내역을 저장한다.
 *
 * 같은 접수번호가 다시 들어오면 덮어쓴다. 허가가 나중에 취소·취하로 바뀌는 경우가
 * 있어서(JOB_GBN_NM은 허가/취하/취소/기타 네 가지다) 최신 상태를 따라가야 한다.
 */
async function savePermits(permits: LandPermit[]): Promise<void> {
  if (DRY_RUN) return;
  for (let i = 0; i < permits.length; i += CHUNK) {
    const { error } = await supabase
      .from("land_permits")
      .upsert(permits.slice(i, i + CHUNK).map(toRow), {
        onConflict: "sgg_cd,acc_year,acc_no,obj_seqno",
      });

    if (error) {
      if (isMissingTable(error.message)) {
        throw new Error(
          "[permit] land_permits 테이블이 없습니다. " +
            "src/db/migrations/002-land-permits.sql을 Supabase SQL Editor에서 실행하세요.",
        );
      }
      throw new Error(`[permit] 저장 실패: ${error.message}`);
    }
  }
}

/**
 * 한 단지의 허가 내역을 기간만큼 수집해 저장하고, 저장한 건수를 반환한다.
 *
 * 자치구 전체를 받아 우리 필지만 남긴다. 조회가 구 단위로만 되기 때문이고,
 * 저장까지 구 전체를 넣으면 우리가 보지도 않을 행이 연 2천 건씩 쌓인다.
 */
export async function collectPermits(
  apt: ApartmentItem,
  from: Date,
  to: Date,
  label = "조사",
  /** 직전 실행 때 본 허가 건의 키. 주면 처음 보는 허가 건 수를 "(+N)"으로 붙인다. */
  seenGranted?: ReadonlySet<string>,
): Promise<LandPermit[]> {
  const parcel = apt.permitParcel;
  if (!parcel) return [];

  const verbose = label !== "조사";
  const all = await fetchPermitRange(parcel.sggCd, from, to, (b, e, n) => {
    // 창별 진행은 백필에서만 찍는다. 매 실행 수집은 창이 하나뿐이라 중복이다.
    if (verbose) console.log(`  ${day(b)}~${day(e)}: ${n}건`);
  });

  const mine = all.filter((p) => matchesParcel(p, parcel));
  await savePermits(mine);

  // 자치구 전체가 0건이면 조회가 빈 결과를 준 것이다 — 강동구만 해도 62일에 400건대가
  // 나온다. 평소엔 굳이 보여줄 숫자가 아니라서, 수상할 때만 꺼내 경고한다.
  if (all.length === 0) {
    console.warn(
      `[토지거래허가 ${label}] 경고: ${day(from)}~${day(to)} 자치구 ${parcel.sggCd} 전체가 0건입니다. ` +
        "허가가 없었던 게 아니라 조회가 빈 결과를 줬을 수 있습니다.",
    );
  }

  const granted = mine.filter((p) => p.jobGbnNm === "허가");
  // 조사 창이 매일 밀리므로 건수 차이가 아니라 처음 보는 접수 건을 센다. 그래야 오래된 건이
  // 창 밖으로 빠지는 날에 새 건이 들어와도 상쇄돼 사라지지 않는다.
  const added = seenGranted
    ? deltaTag(granted.filter((p) => !seenGranted.has(permitKey(p))).length)
    : "";
  console.log(
    `[토지거래허가 ${label}] ${apt.name} ${day(from)}~${day(to)}: ${granted.length}건${added}`,
  );

  return mine;
}

/** 매 실행마다 도는 최신화 — 최근 62일. 과거는 `pnpm backfill:permits`가 따로 채운다. */
export async function updateRecentPermits(apartments: ApartmentItem[]): Promise<void> {
  const { from, to } = recentWindow();

  const lastRun = await loadLastRun<PermitLastRun>("permits");
  const nextRun: PermitLastRun = {};

  for (const apt of apartments) {
    if (!apt.permitParcel) continue;
    // 직전 기록에 이 단지가 없으면(처음 실행, 새로 추가한 단지) 비교하지 않는다.
    const seen = lastRun?.[apt.name] ? new Set(lastRun[apt.name]) : undefined;
    const mine = await collectPermits(apt, from, to, "조사", seen);
    const granted = mine.filter((p) => p.jobGbnNm === "허가").map(permitKey);
    // 0건이면 직전 기록을 유지한다. 조회가 빈 결과를 준 날 빈 목록을 저장하면 다음 실행에서
    // 창 안의 허가가 전부 "처음 본 건"으로 잡힌다. 키는 접수번호라 오래된 키가 남아도 오판은 없다.
    nextRun[apt.name] = granted.length > 0 ? granted : (lastRun?.[apt.name] ?? []);
  }

  // 끝까지 성공했을 때만 기록한다. 중간에 던지면 직전 기록이 그대로 남는다.
  await saveLastRun("permits", nextRun);
}
