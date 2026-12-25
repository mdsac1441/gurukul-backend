type RequestIpServer = {
    requestIP?: (request: Request) => { address?: string } | null;
} | null;

export const getClientIp = (
    request: Request,
    server?: RequestIpServer
): string | undefined => {
    const forwardedFor = request.headers.get("x-forwarded-for");
    if (forwardedFor) {
        return forwardedFor.split(",")[0]?.trim() || undefined;
    }

    const realIp = request.headers.get("x-real-ip");
    if (realIp) return realIp;

    return server?.requestIP?.(request)?.address;
};
