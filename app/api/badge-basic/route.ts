import { paidRoute } from "@/lib/x402";
import { badgeHandler } from "@/lib/services/verify-services";
export const { POST, GET } = paidRoute("badge-basic", badgeHandler("basic", 1));
export const maxDuration = 60;
