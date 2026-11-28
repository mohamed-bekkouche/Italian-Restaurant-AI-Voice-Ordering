import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

function D(n: number | string): string {
  return String(n);
}

async function main() {
  // ---------------------------------------------------------------
  // 0. Clear existing data (idempotent seed)
  // ---------------------------------------------------------------
  await prisma.orderItemModifier.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.productSize.deleteMany();
  await prisma.modifier.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
  await prisma.restaurant.deleteMany();
  console.log('Cleared existing data.');

  // ---------------------------------------------------------------
  // 1. Demo restaurant
  // ---------------------------------------------------------------
  const restaurant = await prisma.restaurant.upsert({
    where: { slug: 'bella-napoli' },
    update: {},
    create: {
      name: 'Bella Napoli',
      slug: 'bella-napoli',
      deliveryFee: D('2.50'),
    },
  });
  console.log('Restaurant:', restaurant.name);

  // ---------------------------------------------------------------
  // 2. Categories
  // ---------------------------------------------------------------
  const [pizze, pasta, bevande] = await Promise.all([
    prisma.category.create({
      data: { name: 'Pizze', restaurantId: restaurant.id },
    }),
    prisma.category.create({
      data: { name: 'Pasta', restaurantId: restaurant.id },
    }),
    prisma.category.create({
      data: { name: 'Bevande', restaurantId: restaurant.id },
    }),
  ]);

  // ---------------------------------------------------------------
  // 3. Modifiers
  // ---------------------------------------------------------------
  const extraMozzarella = await prisma.modifier.create({
    data: { name: 'Extra mozzarella', price: D('1.50') },
  });
  const extraProsciutto = await prisma.modifier.create({
    data: { name: 'Extra prosciutto', price: D('2.00') },
  });
  const extraSpicy = await prisma.modifier.create({
    data: { name: 'Piccante (extra peperoncino)', price: D('0.50') },
  });
  const glutenFreeBase = await prisma.modifier.create({
    data: { name: 'Base senza glutine', price: D('2.00') },
  });

  const pizzaModifierIds = [
    extraMozzarella.id,
    extraProsciutto.id,
    extraSpicy.id,
    glutenFreeBase.id,
  ];
  const pastaModifierIds = [extraSpicy.id];

  const pizzaSizes = [
    { name: 'Personale', priceDelta: '0' },
    { name: 'Grande', priceDelta: '3.00' },
  ];

  // ---------------------------------------------------------------
  // 4. Products + sizes + modifier links
  // ---------------------------------------------------------------
  async function addProduct({
    name,
    description,
    price,
    categoryId,
    sizes,
    modifierIds,
  }: {
    name: string;
    description?: string | null;
    price: string;
    categoryId: string;
    sizes?: { name: string; priceDelta: string }[];
    modifierIds?: string[];
  }) {
    const product = await prisma.product.create({
      data: {
        name,
        description,
        price: D(price),
        categoryId,
      },
    });

    if (sizes && sizes.length > 0) {
      await prisma.productSize.createMany({
        data: sizes.map((s) => ({
          productId: product.id,
          name: s.name,
          priceDelta: D(s.priceDelta),
        })),
      });
    }

    if (modifierIds && modifierIds.length > 0) {
      await prisma.product.update({
        where: { id: product.id },
        data: {
          modifiers: {
            connect: modifierIds.map((id) => ({ id })),
          },
        },
      });
    }

    return product;
  }

  // Pizze
  await addProduct({
    name: 'Margherita',
    description: 'Pomodoro, mozzarella, basilico.',
    price: '8.50',
    categoryId: pizze.id,
    sizes: pizzaSizes,
    modifierIds: pizzaModifierIds,
  });
  await addProduct({
    name: 'Marinara',
    description: 'Pomodoro, aglio, origano.',
    price: '7.00',
    categoryId: pizze.id,
    sizes: pizzaSizes,
    modifierIds: [extraSpicy.id],
  });
  await addProduct({
    name: 'Diavola',
    description: 'Pomodoro, mozzarella, salame piccante.',
    price: '10.50',
    categoryId: pizze.id,
    sizes: pizzaSizes,
    modifierIds: pizzaModifierIds,
  });
  await addProduct({
    name: 'Quattro Formaggi',
    description: 'Mozzarella, gorgonzola, parmigiano, fontina.',
    price: '11.00',
    categoryId: pizze.id,
    sizes: pizzaSizes,
    modifierIds: pizzaModifierIds,
  });
  await addProduct({
    name: 'Prosciutto e Funghi',
    description: 'Pomodoro, mozzarella, prosciutto cotto, funghi.',
    price: '10.00',
    categoryId: pizze.id,
    sizes: pizzaSizes,
    modifierIds: pizzaModifierIds,
  });

  // Pasta
  await addProduct({
    name: 'Spaghetti Carbonara',
    description: 'Uovo, pecorino, guanciale, pepe.',
    price: '12.00',
    categoryId: pasta.id,
    modifierIds: pastaModifierIds,
  });
  await addProduct({
    name: 'Penne all\'Arrabbiata',
    description: 'Pomodoro, aglio, peperoncino.',
    price: '10.00',
    categoryId: pasta.id,
    modifierIds: pastaModifierIds,
  });
  await addProduct({
    name: 'Lasagna',
    description: 'Pasta al forno con ragù e besciamella.',
    price: '13.00',
    categoryId: pasta.id,
    modifierIds: pastaModifierIds,
  });
  await addProduct({
    name: 'Tagliatelle al Ragù',
    description: 'Tagliatelle con ragù alla bolognese.',
    price: '13.50',
    categoryId: pasta.id,
    modifierIds: pastaModifierIds,
  });

  // Bevande
  await addProduct({
    name: 'Coca-Cola',
    description: 'Bibita analcolica.',
    price: '2.50',
    categoryId: bevande.id,
  });
  await addProduct({
    name: 'Acqua Naturale',
    description: 'Acqua minerale naturale.',
    price: '1.50',
    categoryId: bevande.id,
  });
  await addProduct({
    name: 'Acqua Frizzante',
    description: 'Acqua minerale frizzante.',
    price: '1.50',
    categoryId: bevande.id,
  });

  console.log('Seed complete: Bella Napoli menu loaded.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
