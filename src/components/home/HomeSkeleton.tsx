import { Skeleton } from '../ui/skeleton';

export const HomeSkeleton = () => {
    return (
        <div className="w-full h-dvh flex flex-col bg-[#f7f8f6] relative overflow-hidden">
            <div className="flex-1 flex flex-col overflow-y-auto pb-24 px-5 pt-4 gap-4 max-w-[540px] w-full mx-auto">
                {/* Top logo + GPS pill */}
                <div className="flex items-center justify-between">
                    <Skeleton className="h-7 w-24 rounded-lg" />
                    <Skeleton className="h-8 w-36 rounded-full" />
                </div>

                {/* Headline + Search input */}
                <div className="space-y-3 mt-1">
                    <Skeleton className="h-8 w-44 rounded-lg" />
                    <Skeleton className="h-12 w-full rounded-2xl" />
                </div>

                {/* Casa / Trabalho */}
                <div className="grid grid-cols-2 gap-2.5">
                    <Skeleton className="h-14 rounded-2xl" />
                    <Skeleton className="h-14 rounded-2xl" />
                </div>

                {/* Bento 4 service cards */}
                <div className="grid grid-cols-3 gap-2.5">
                    <Skeleton className="col-span-2 h-[88px] rounded-2xl" />
                    <Skeleton className="col-span-1 h-[88px] rounded-2xl" />
                    <Skeleton className="col-span-1 h-[88px] rounded-2xl" />
                    <Skeleton className="col-span-2 h-[88px] rounded-2xl" />
                </div>

                {/* Perto de si mini-map */}
                <div className="space-y-2">
                    <div className="flex justify-between">
                        <Skeleton className="h-5 w-24 rounded-md" />
                        <Skeleton className="h-5 w-28 rounded-full" />
                    </div>
                    <Skeleton className="h-[190px] w-full rounded-[22px]" />
                </div>
            </div>

            {/* Bottom Navbar Skeleton */}
            <div className="shrink-0 bg-white border-t border-gray-200 px-4 py-2.5 grid grid-cols-4 gap-3">
                <Skeleton className="h-10 rounded-xl" />
                <Skeleton className="h-10 rounded-xl" />
                <Skeleton className="h-10 rounded-xl" />
                <Skeleton className="h-10 rounded-xl" />
            </div>
        </div>
    );
};
