/** The dashboard while its figures are being read: the same ground and the same places, so that nothing jumps. */
export default function Loading() {
  const box = "animate-pulse rounded-[14px] border border-[var(--border)] bg-[rgb(var(--surface-rgb)/0.7)]", line = "animate-pulse rounded-md bg-white/15";
  return (
    <div role="status" aria-label="Loading" className="fm-home">
      <div className="fm-hero min-h-[457px] px-5 py-5 sm:min-h-[451px] sm:px-8 sm:py-6 md:min-h-[428px] min-[1130px]:min-h-[261px] min-[1700px]:min-h-[192px]">
        <div className={`${line} h-5 w-52`} />
        <div className={`${line} mt-3 h-9 w-[min(100%,440px)]`} />
        <div className={`${line} mt-10 h-3 w-[min(100%,860px)]`} />
      </div>
      <div className="flex flex-col gap-2.5"><div className="fm-band deep" /><div className="fm-band" /></div>
      <div className={`${box} h-[39px] w-[min(100%,420px)]`} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6 md:gap-4 xl:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <div key={i} className={`${box} h-[125px] max-md:last:col-span-2 md:h-[156px] xl:col-span-1 xl:h-[180px] min-[1360px]:h-[158px] 2xl:h-[166px] min-[1850px]:h-[169px] ${i < 3 ? "md:col-span-2" : "md:col-span-3"}`} />)}</div>
      <div className="fm-swipe grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className={`${box} h-[107px] sm:h-[77px] xl:h-[116px] min-[1360px]:h-[97px] min-[1700px]:h-[77px]`} />)}</div>
      <div className="fm-views h-[42px] lg:h-[38px]" />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"><div className={`${box} h-[356px]`} /><div className={`${box} h-[356px] max-xl:hidden`} /></div>
    </div>
  );
}
