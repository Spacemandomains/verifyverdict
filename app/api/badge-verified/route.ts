import { paidRoute } from "@/lib/x402";
import { badgeHandler } from "@/lib/services/verify-services";
export const { POST, GET } = paidRoute("badge-verified", badgeHandler("verified", 5));
export const maxDuration = 60;
