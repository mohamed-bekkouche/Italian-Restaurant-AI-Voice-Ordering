import { Router } from 'express';
import { prisma } from '../prisma';
import { HttpError, asyncHandler } from '../middleware/error';

const router = Router();

// GET /api/menu
// Full menu: categories -> products -> sizes, modifiers
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const categories = await prisma.category.findMany({
      where: { restaurant: { isActive: true } },
      include: {
        products: {
          where: { available: true },
          include: {
            sizes: true,
            modifiers: {
              select: { id: true, name: true, price: true },
            },
          },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });

    const payload = categories.map((category) => ({
      id: category.id,
      name: category.name,
      products: category.products.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        price: Number(p.price),
        available: p.available,
        sizes: p.sizes.map((s) => ({
          id: s.id,
          name: s.name,
          priceDelta: Number(s.priceDelta),
        })),
        modifiers: p.modifiers.map((m) => ({
          id: m.id,
          name: m.name,
          price: Number(m.price),
        })),
      })),
    }));

    res.json({ restaurant: 'Bella Napoli', categories: payload });
  }),
);

// GET /api/menu/products/:id
router.get(
  '/products/:id',
  asyncHandler(async (req, res) => {
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: { sizes: true, modifiers: true, category: true },
    });
    if (!product) throw new HttpError('Product not found', 404);
    res.json({
      id: product.id,
      name: product.name,
      description: product.description,
      price: Number(product.price),
      available: product.available,
      category: product.category.name,
      sizes: product.sizes.map((s) => ({
        id: s.id,
        name: s.name,
        priceDelta: Number(s.priceDelta),
      })),
      modifiers: product.modifiers.map((m) => ({
        id: m.id,
        name: m.name,
        price: Number(m.price),
      })),
    });
  }),
);

// GET /api/menu/products/:id/availability
router.get(
  '/products/:id/availability',
  asyncHandler(async (req, res) => {
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      select: { id: true, name: true, available: true },
    });
    if (!product) throw new HttpError('Product not found', 404);
    res.json({ productId: product.id, name: product.name, available: product.available });
  }),
);

export default router;
