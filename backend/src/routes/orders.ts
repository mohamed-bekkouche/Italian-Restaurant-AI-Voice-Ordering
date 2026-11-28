import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { HttpError, asyncHandler } from '../middleware/error';
import { z } from 'zod';

const router = Router();

const ORDER_TYPES = ['delivery', 'takeaway'] as const;

const orderIdParam = z.object({
  orderId: z.string().uuid('Invalid order id'),
});

const itemIdParam = z.object({
  orderId: z.string().uuid('Invalid order id'),
  itemId: z.string().uuid('Invalid item id'),
});

const addItemBody = z.object({
  productId: z.string().uuid('Invalid product id'),
  quantity: z.number().int().positive().default(1),
  sizeId: z.string().uuid().optional().nullable(),
  modifierIds: z.array(z.string().uuid()).default([]),
});

const updateQtyBody = z.object({
  quantity: z.number().int().positive(),
});

const updateModifiersBody = z.object({
  modifierIds: z.array(z.string().uuid()),
});

const setTypeBody = z.object({
  type: z.enum(['delivery', 'takeaway']),
});

const setCustomerBody = z.object({
  name: z.string().min(1, 'Name is required'),
  phone: z.string().min(0, 'Phone is optional').optional(),
});

const setAddressBody = z.object({
  address: z.string().min(1, 'Address is required'),
});

function toNum(d: Prisma.Decimal | null | undefined): number {
  return d ? Number(d) : 0;
}

// Recalculate and persist order totals.
async function recalculateOrder(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: {
        include: {
          product: true,
          size: true,
          modifiers: { include: { modifier: true } },
        },
      },
    },
  });
  if (!order) throw new HttpError('Order not found', 404);

  let subtotal = 0;
  for (const item of order.items) {
    let line = toNum(item.product.price);
    if (item.size) line += toNum(item.size.priceDelta);
    for (const m of item.modifiers) line += toNum(m.modifier.price);
    subtotal += line * item.quantity;
  }

  const isDelivery = order.orderType === 'delivery';
  const restaurant = await prisma.restaurant.findFirst();
  const fee = isDelivery ? toNum(restaurant?.deliveryFee) : 0;
  const total = subtotal + fee;

  return prisma.order.update({
    where: { id: orderId },
    data: { subtotal: new Prisma.Decimal(subtotal), deliveryFee: new Prisma.Decimal(fee), total: new Prisma.Decimal(total) },
    include: {
      items: {
        include: {
          product: true,
          size: true,
          modifiers: { include: { modifier: true } },
        },
        orderBy: { id: 'asc' },
      },
    },
  });
}

// POST /api/orders/draft
router.post(
  '/draft',
  asyncHandler(async (_req, res) => {
    const order = await prisma.order.create({
      data: {
        status: 'Draft',
        orderType: 'takeaway',
        subtotal: new Prisma.Decimal(0),
        deliveryFee: new Prisma.Decimal(0),
        total: new Prisma.Decimal(0),
      },
      include: { items: { include: { product: true, size: true, modifiers: { include: { modifier: true } } } } },
    });
    res.status(201).json(order);
  }),
);

// POST /api/orders/:orderId/items
router.post(
  '/:orderId/items',
  asyncHandler(async (req, res) => {
    const { orderId } = orderIdParam.parse(req.params);
    const body = addItemBody.parse(req.body);

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order) throw new HttpError('Order not found', 404);
    if (order.status !== 'Draft' && order.status !== 'PendingConfirmation') {
      throw new HttpError('Cannot modify a confirmed or cancelled order', 400);
    }

    const product = await prisma.product.findUnique({
      where: { id: body.productId },
      include: { sizes: true, modifiers: true },
    });
    if (!product) throw new HttpError('Product not found', 404);
    if (!product.available) throw new HttpError(`"${product.name}" is not available`, 400);

    let size;
    if (body.sizeId) {
      size = product.sizes.find((s) => s.id === body.sizeId);
      if (!size) throw new HttpError('Size not available for this product', 400);
    }

    const validModifierIds = new Set(product.modifiers.map((m) => m.id));
    for (const mid of body.modifierIds) {
      if (!validModifierIds.has(mid)) throw new HttpError('Modifier not available for this product', 400);
    }

    const item = await prisma.orderItem.create({
      data: {
        orderId,
        productId: body.productId,
        quantity: body.quantity,
        sizeId: body.sizeId ?? null,
        modifiers:
          body.modifierIds.length > 0
            ? {
                create: body.modifierIds.map((modifierId) => ({ modifierId })),
              }
            : undefined,
      },
      include: {
        product: true,
        size: true,
        modifiers: { include: { modifier: true } },
      },
    });

    await recalculateOrder(orderId);
    res.status(201).json(item);
  }),
);

// DELETE /api/orders/:orderId/items/:itemId
router.delete(
  '/:orderId/items/:itemId',
  asyncHandler(async (req, res) => {
    const { orderId, itemId } = itemIdParam.parse(req.params);
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new HttpError('Order not found', 404);
    if (order.status !== 'Draft' && order.status !== 'PendingConfirmation') {
      throw new HttpError('Cannot modify a confirmed or cancelled order', 400);
    }

    const item = await prisma.orderItem.findFirst({
      where: { id: itemId, orderId },
    });
    if (!item) throw new HttpError('Order item not found', 404);

    await prisma.orderItem.delete({ where: { id: itemId } });
    await recalculateOrder(orderId);
    res.json({ removed: true, itemId });
  }),
);

// PATCH /api/orders/:orderId/items/:itemId/quantity
router.patch(
  '/:orderId/items/:itemId/quantity',
  asyncHandler(async (req, res) => {
    const { orderId, itemId } = itemIdParam.parse(req.params);
    const body = updateQtyBody.parse(req.body);
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new HttpError('Order not found', 404);
    if (order.status !== 'Draft' && order.status !== 'PendingConfirmation') {
      throw new HttpError('Cannot modify a confirmed or cancelled order', 400);
    }

    const item = await prisma.orderItem.findFirst({ where: { id: itemId, orderId } });
    if (!item) throw new HttpError('Order item not found', 404);

    await prisma.orderItem.update({ where: { id: itemId }, data: { quantity: body.quantity } });
    await recalculateOrder(orderId);
    res.json({ updated: true, itemId, quantity: body.quantity });
  }),
);

// PATCH /api/orders/:orderId/items/:itemId/modifiers
router.patch(
  '/:orderId/items/:itemId/modifiers',
  asyncHandler(async (req, res) => {
    const { orderId, itemId } = itemIdParam.parse(req.params);
    const body = updateModifiersBody.parse(req.body);
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new HttpError('Order not found', 404);
    if (order.status !== 'Draft' && order.status !== 'PendingConfirmation') {
      throw new HttpError('Cannot modify a confirmed or cancelled order', 400);
    }

    const item = await prisma.orderItem.findFirst({
      where: { id: itemId, orderId },
      include: { product: { include: { modifiers: true } } },
    });
    if (!item) throw new HttpError('Order item not found', 404);

    const validModifierIds = new Set(item.product.modifiers.map((m) => m.id));
    for (const mid of body.modifierIds) {
      if (!validModifierIds.has(mid)) throw new HttpError('Modifier not available for this product', 400);
    }

    await prisma.orderItemModifier.deleteMany({ where: { orderItemId: itemId } });
    if (body.modifierIds.length > 0) {
      await prisma.orderItemModifier.createMany({
        data: body.modifierIds.map((modifierId) => ({ orderItemId: itemId, modifierId })),
      });
    }
    await recalculateOrder(orderId);
    res.json({ updated: true, itemId, modifierIds: body.modifierIds });
  }),
);

// GET /api/orders/:orderId/total
router.get(
  '/:orderId/total',
  asyncHandler(async (req, res) => {
    const { orderId } = orderIdParam.parse(req.params);
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            product: true,
            size: true,
            modifiers: { include: { modifier: true } },
          },
        },
      },
    });
    if (!order) throw new HttpError('Order not found', 404);

    let subtotal = 0;
    for (const item of order.items) {
      let line = toNum(item.product.price);
      if (item.size) line += toNum(item.size.priceDelta);
      for (const m of item.modifiers) line += toNum(m.modifier.price);
      subtotal += line * item.quantity;
    }
    const restaurant = await prisma.restaurant.findFirst();
    const fee = order.orderType === 'delivery' ? toNum(restaurant?.deliveryFee) : 0;
    const total = subtotal + fee;

    res.json({ orderId, subtotal, deliveryFee: fee, total, items: order.items.length });
  }),
);

// PATCH /api/orders/:orderId/type
router.patch(
  '/:orderId/type',
  asyncHandler(async (req, res) => {
    const { orderId } = orderIdParam.parse(req.params);
    const body = setTypeBody.parse(req.body);
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new HttpError('Order not found', 404);
    await recalculateOrder(orderId); // ensures delivery fee applied
    const updated = await prisma.order.update({
      where: { id: orderId },
      data: { orderType: body.type },
    });
    await recalculateOrder(orderId);
    res.json(updated);
  }),
);

// PATCH /api/orders/:orderId/customer
router.patch(
  '/:orderId/customer',
  asyncHandler(async (req, res) => {
    const { orderId } = orderIdParam.parse(req.params);
    const body = setCustomerBody.parse(req.body);

    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new HttpError('Order not found', 404);

    // Upsert a customer record keyed by phone
    let customer = await prisma.customer.findUnique({ where: { phone: body.phone } });
    if (!customer) {
      customer = await prisma.customer.create({ data: { name: body.name, phone: body.phone } });
    } else if (customer.name !== body.name) {
      customer = await prisma.customer.update({ where: { id: customer.id }, data: { name: body.name } });
    }

    const updated = await prisma.order.update({
      where: { id: orderId },
      data: { customerName: body.name, customerPhone: body.phone, customerId: customer.id },
    });
    res.json(updated);
  }),
);

// PATCH /api/orders/:orderId/address
router.patch(
  '/:orderId/address',
  asyncHandler(async (req, res) => {
    const { orderId } = orderIdParam.parse(req.params);
    const body = setAddressBody.parse(req.body);
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new HttpError('Order not found', 404);
    const updated = await prisma.order.update({
      where: { id: orderId },
      data: { deliveryAddress: body.address },
    });
    res.json(updated);
  }),
);

// GET /api/orders/:orderId/summary
router.get(
  '/:orderId/summary',
  asyncHandler(async (req, res) => {
    const { orderId } = orderIdParam.parse(req.params);
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            product: true,
            size: true,
            modifiers: { include: { modifier: true } },
          },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!order) throw new HttpError('Order not found', 404);

    const items = order.items.map((item) => {
      let line = toNum(item.product.price);
      if (item.size) line += toNum(item.size.priceDelta);
      const modPrices = item.modifiers.map((m) => toNum(m.modifier.price));
      line += modPrices.reduce((a, b) => a + b, 0);
      return {
        id: item.id,
        product: item.product.name,
        quantity: item.quantity,
        size: item.size?.name ?? null,
        modifiers: item.modifiers.map((m) => m.modifier.name),
        unitPrice: Number(item.product.price),
        lineTotal: line * item.quantity,
      };
    });

    const subtotal = items.reduce((a, b) => a + b.lineTotal, 0);
    const restaurant = await prisma.restaurant.findFirst();
    const deliveryFee = order.orderType === 'delivery' ? toNum(restaurant?.deliveryFee) : 0;
    const total = subtotal + deliveryFee;

    res.json({
      id: order.id,
      status: order.status,
      orderType: order.orderType,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      deliveryAddress: order.deliveryAddress,
      items,
      subtotal,
      deliveryFee,
      total,
      createdAt: order.createdAt,
    });
  }),
);

// POST /api/orders/:orderId/confirm
router.post(
  '/:orderId/confirm',
  asyncHandler(async (req, res) => {
    const { orderId } = orderIdParam.parse(req.params);
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order) throw new HttpError('Order not found', 404);
    if (order.status === 'Confirmed') throw new HttpError('Order already confirmed', 400);
    if (order.status === 'Cancelled') throw new HttpError('Cannot confirm a cancelled order', 400);
    if (order.items.length === 0) throw new HttpError('Cannot confirm an empty order', 400);

    if (order.orderType === 'delivery') {
      if (!order.deliveryAddress) throw new HttpError('Delivery address is required', 400);
      if (!order.customerName) throw new HttpError('Customer name is required for delivery', 400);
    } else {
      if (!order.customerName) throw new HttpError('Customer name is required', 400);
    }

    // Recalculate totals one final time before confirming
    await recalculateOrder(orderId);

    const updated = await prisma.order.update({
      where: { id: orderId },
      data: { status: 'Confirmed' },
      include: { items: { include: { product: true, size: true, modifiers: { include: { modifier: true } } } } },
    });

    res.json({
      confirmed: true,
      orderId: updated.id,
      status: updated.status,
      total: Number(updated.total),
      message: 'Ordine confermato con successo.',
    });
  }),
);

export default router;
