import { paidRoute } from "@/lib/x402";
import { badgeHandler } from "@/lib/services/verify-services";
export const { POST, GET } = paidRoute("badge-watch", badgeHandler("watch", 25));
export const maxDuration = 60;
