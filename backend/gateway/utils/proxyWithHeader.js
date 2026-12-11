import proxy from "express-http-proxy";

export const proxyWithHeader = (serviceUrl) => {
    return proxy(serviceUrl, {
        limit: "50mb",
        proxyReqOptDecorator: (proxyReqOpts, srcReq) => {
            // Add any necessary headers here
            if (srcReq.user){
             proxyReqOpts.headers['x-user-id'] = srcReq.user.userId; 
            }
            return proxyReqOpts
        }
    });
};
