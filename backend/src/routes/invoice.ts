import { Router } from "express";
import * as invoiceController from "../controllers/invoice-controller.js";
import { asyncHandler } from "../utils/errors.js";

export const invoicesRouter = Router();

invoicesRouter.get("/", asyncHandler(invoiceController.list));
invoicesRouter.get("/summary", asyncHandler(invoiceController.summary)); // before "/:id"
invoicesRouter.get("/:id", asyncHandler(invoiceController.getOne));
invoicesRouter.get("/:id/events", asyncHandler(invoiceController.getEvents));
invoicesRouter.post("/:id/sync", asyncHandler(invoiceController.sync));