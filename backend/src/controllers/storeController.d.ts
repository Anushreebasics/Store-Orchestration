import { Request, Response } from "express";
export declare class StoreController {
    private storeService;
    constructor();
    createStore: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    listStores: (_req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    getStore: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    deleteStore: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    updateStore: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
}
//# sourceMappingURL=storeController.d.ts.map