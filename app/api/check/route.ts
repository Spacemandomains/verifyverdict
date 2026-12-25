import { paidRoute } from "@/lib/x402";
import { checkHandler } from "@/lib/services/verify-services";
export const { POST, GET } = paidRoute("check", checkHandler);
export const maxDuration = 60;
