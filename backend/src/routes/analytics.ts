import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { asyncHandler, HttpError } from '../middleware/error';
import { z } from 'zod';

const router = Router();

// ---------------------------------------------------------------------------
// Validation schemas
// ---------------------------------------------------------------------------

const sessionSchema = z.object({
  sessionId: z.string().min(1),
  language: z.string().optional(),
  status: z.string().optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  durationMs: z.number().int().optional(),
  customerTurns: z.number().int().optional(),
  assistantTurns: z.number().int().optional(),
  firstResponseLatencyMs: z.number().int().optional(),
  avgResponseLatencyMs: z.number().optional(),
  p95ResponseLatencyMs: z.number().optional(),
  toolCalls: z.number().int().optional(),
  toolErrors: z.number().int().optional(),
  geminiErrors: z.number().int().optional(),
  orderCreated: z.boolean().optional(),
  orderConfirmed: z.boolean().optional(),
  orderCancelled: z.boolean().optional(),
  orderTotal: z.string().optional(),
  orderItemsCount: z.number().int().optional(),
});

const turnSchema = z.object({
  sessionId: z.string().min(1),
  turnNumber: z.number().int(),
  speaker: z.string(),
  startTime: z.string(),
  endTime: z.string().optional(),
  durationMs: z.number().int().optional(),
  textLength: z.number().int().optional(),
});

const toolCallSchema = z.object({
  sessionId: z.string().min(1),
  toolName: z.string(),
  startTime: z.string(),
  endTime: z.string().optional(),
  durationMs: z.number().int().optional(),
  success: z.boolean().optional(),
  errorMessage: z.string().optional(),
});

// ---------------------------------------------------------------------------
// Session endpoints
// ---------------------------------------------------------------------------

router.post(
  '/session',
  asyncHandler(async (req, res) => {
    const data = sessionSchema.parse(req.body);
    const session = await prisma.conversationSession.upsert({
      where: { sessionId: data.sessionId },
      create: {
        sessionId: data.sessionId,
        language: data.language ?? 'darija',
        status: data.status ?? 'active',
        startTime: data.startTime ? new Date(data.startTime) : new Date(),
        endTime: data.endTime ? new Date(data.endTime) : undefined,
        durationMs: data.durationMs,
        customerTurns: data.customerTurns ?? 0,
        assistantTurns: data.assistantTurns ?? 0,
        firstResponseLatencyMs: data.firstResponseLatencyMs,
        avgResponseLatencyMs: data.avgResponseLatencyMs,
        p95ResponseLatencyMs: data.p95ResponseLatencyMs,
        toolCalls: data.toolCalls ?? 0,
        toolErrors: data.toolErrors ?? 0,
        geminiErrors: data.geminiErrors ?? 0,
        orderCreated: data.orderCreated ?? false,
        orderConfirmed: data.orderConfirmed ?? false,
        orderCancelled: data.orderCancelled ?? false,
        orderTotal: data.orderTotal ? new Prisma.Decimal(data.orderTotal) : undefined,
        orderItemsCount: data.orderItemsCount ?? 0,
      },
      update: {
        status: data.status,
        endTime: data.endTime ? new Date(data.endTime) : undefined,
        durationMs: data.durationMs,
        customerTurns: data.customerTurns,
        assistantTurns: data.assistantTurns,
        firstResponseLatencyMs: data.firstResponseLatencyMs,
        avgResponseLatencyMs: data.avgResponseLatencyMs,
        p95ResponseLatencyMs: data.p95ResponseLatencyMs,
        toolCalls: data.toolCalls,
        toolErrors: data.toolErrors,
        geminiErrors: data.geminiErrors,
        orderCreated: data.orderCreated,
        orderConfirmed: data.orderConfirmed,
        orderCancelled: data.orderCancelled,
        orderTotal: data.orderTotal ? new Prisma.Decimal(data.orderTotal) : undefined,
        orderItemsCount: data.orderItemsCount,
      },
    });
    res.json(session);
  }),
);

// ---------------------------------------------------------------------------
// Turn endpoints
// ---------------------------------------------------------------------------

router.post(
  '/turn',
  asyncHandler(async (req, res) => {
    const data = turnSchema.parse(req.body);
    const turn = await prisma.conversationTurn.create({
      data: {
        sessionId: data.sessionId,
        turnNumber: data.turnNumber,
        speaker: data.speaker,
        startTime: new Date(data.startTime),
        endTime: data.endTime ? new Date(data.endTime) : undefined,
        durationMs: data.durationMs,
        textLength: data.textLength,
      },
    });
    res.json(turn);
  }),
);

// ---------------------------------------------------------------------------
// Tool call endpoints
// ---------------------------------------------------------------------------

router.post(
  '/tool',
  asyncHandler(async (req, res) => {
    const data = toolCallSchema.parse(req.body);
    const toolCall = await prisma.toolCall.create({
      data: {
        sessionId: data.sessionId,
        toolName: data.toolName,
        startTime: new Date(data.startTime),
        endTime: data.endTime ? new Date(data.endTime) : undefined,
        durationMs: data.durationMs,
        success: data.success ?? true,
        errorMessage: data.errorMessage,
      },
    });
    res.json(toolCall);
  }),
);

// ---------------------------------------------------------------------------
// Summary endpoint (dashboard KPIs)
// ---------------------------------------------------------------------------

router.get(
  '/summary',
  asyncHandler(async (_req, res) => {
    const sessions = await prisma.conversationSession.findMany();

    const totalConversations = sessions.length;
    const completedSessions = sessions.filter((s) => s.status === 'completed');
    const failedSessions = sessions.filter(
      (s) => s.status === 'failed' || s.status === 'disconnected',
    );

    const latencies = sessions
      .filter((s) => s.firstResponseLatencyMs != null)
      .map((s) => s.firstResponseLatencyMs!)
      .sort((a, b) => a - b);

    const avgLatency =
      latencies.length > 0
        ? latencies.reduce((a, b) => a + b, 0) / latencies.length
        : 0;
    const p95Latency =
      latencies.length > 0
        ? latencies[Math.ceil(latencies.length * 0.95) - 1] || 0
        : 0;

    const totalOrders = sessions.filter((s) => s.orderCreated).length;
    const confirmedOrders = sessions.filter((s) => s.orderConfirmed).length;
    const conversionRate =
      totalOrders > 0 ? (confirmedOrders / totalOrders) * 100 : 0;

    const orderTotals = sessions
      .filter((s) => s.orderTotal != null)
      .map((s) => Number(s.orderTotal));
    const avgOrderValue =
      orderTotals.length > 0
        ? orderTotals.reduce((a, b) => a + b, 0) / orderTotals.length
        : 0;

    const totalToolCalls = sessions.reduce(
      (a, b) => a + (b.toolCalls ?? 0),
      0,
    );
    const totalToolErrors = sessions.reduce(
      (a, b) => a + (b.toolErrors ?? 0),
      0,
    );
    const errorRate =
      totalToolCalls > 0 ? (totalToolErrors / totalToolCalls) * 100 : 0;

    res.json({
      totalConversations,
      completedSessions: completedSessions.length,
      failedSessions: failedSessions.length,
      avgFirstResponseLatencyMs: Math.round(avgLatency * 100) / 100,
      p95FirstResponseLatencyMs: Math.round(p95Latency * 100) / 100,
      totalOrders,
      confirmedOrders,
      orderConversionRate: Math.round(conversionRate * 100) / 100,
      avgOrderValue: Math.round(avgOrderValue * 100) / 100,
      totalToolCalls,
      totalToolErrors,
      errorRate: Math.round(errorRate * 100) / 100,
    });
  }),
);

// ---------------------------------------------------------------------------
// Sessions list endpoint (with filters)
// ---------------------------------------------------------------------------

router.get(
  '/sessions',
  asyncHandler(async (req, res) => {
    const language = req.query.language as string;
    const status = req.query.status as string;
    const startDate = req.query.startDate as string;
    const endDate = req.query.endDate as string;
    const limit = Math.min(
      parseInt(req.query.limit as string, 10) || 50,
      100,
    );

    const where: Prisma.ConversationSessionWhereInput = {};

    if (language) where.language = language;
    if (status) where.status = status;

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    const sessions = await prisma.conversationSession.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        sessionId: true,
        language: true,
        status: true,
        startTime: true,
        endTime: true,
        durationMs: true,
        customerTurns: true,
        assistantTurns: true,
        firstResponseLatencyMs: true,
        toolCalls: true,
        toolErrors: true,
        geminiErrors: true,
        orderCreated: true,
        orderConfirmed: true,
        orderCancelled: true,
        orderTotal: true,
        orderItemsCount: true,
        createdAt: true,
      },
    });

    res.json(sessions);
  }),
);

// ---------------------------------------------------------------------------
// Latency over time chart
// ---------------------------------------------------------------------------

router.get(
  '/latency-over-time',
  asyncHandler(async (_req, res) => {
    const sessions = await prisma.conversationSession.findMany({
      where: {
        firstResponseLatencyMs: { not: null },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        createdAt: true,
        firstResponseLatencyMs: true,
        language: true,
      },
      take: 200,
    });

    const data = sessions.map((s) => ({
      timestamp: s.createdAt,
      latencyMs: s.firstResponseLatencyMs,
      language: s.language,
    }));

    res.json(data);
  }),
);

// ---------------------------------------------------------------------------
// Performance by language
// ---------------------------------------------------------------------------

router.get(
  '/by-language',
  asyncHandler(async (_req, res) => {
    const sessions = await prisma.conversationSession.findMany({
      select: {
        language: true,
        firstResponseLatencyMs: true,
        orderConfirmed: true,
        orderCreated: true,
        orderTotal: true,
        toolErrors: true,
        toolCalls: true,
      },
    });

    const byLanguage: Record<string, any> = {};

    for (const s of sessions) {
      if (!byLanguage[s.language]) {
        byLanguage[s.language] = {
          language: s.language,
          sessions: 0,
          latencies: [] as number[],
          confirmedOrders: 0,
          totalOrders: 0,
          totalOrderValue: 0,
          toolErrors: 0,
          toolCalls: 0,
        };
      }
      const lang = byLanguage[s.language];
      lang.sessions++;
      if (s.firstResponseLatencyMs != null) {
        lang.latencies.push(s.firstResponseLatencyMs);
      }
      if (s.orderCreated) lang.totalOrders++;
      if (s.orderConfirmed) {
        lang.confirmedOrders++;
        if (s.orderTotal != null) lang.totalOrderValue += Number(s.orderTotal);
      }
      lang.toolErrors += s.toolErrors;
      lang.toolCalls += s.toolCalls;
    }

    const result = Object.values(byLanguage).map((lang) => {
      const sorted = lang.latencies.sort((a: number, b: number) => a - b);
      const avgLatency =
        sorted.length > 0
          ? sorted.reduce((a, b) => a + b, 0) / sorted.length
          : 0;
      const p95Latency =
        sorted.length > 0
          ? sorted[Math.ceil(sorted.length * 0.95) - 1] || 0
          : 0;

      return {
        language: lang.language,
        sessions: lang.sessions,
        avgFirstResponseLatencyMs: Math.round(avgLatency * 100) / 100,
        p95FirstResponseLatencyMs: Math.round(p95Latency * 100) / 100,
        totalOrders: lang.totalOrders,
        confirmedOrders: lang.confirmedOrders,
        orderConversionRate:
          lang.totalOrders > 0
            ? Math.round((lang.confirmedOrders / lang.totalOrders) * 100 * 100) /
              100
            : 0,
        avgOrderValue:
          lang.totalOrders > 0
            ? Math.round((lang.totalOrderValue / lang.totalOrders) * 100) /
              100
            : 0,
        toolErrors: lang.toolErrors,
        toolCalls: lang.toolCalls,
        errorRate:
          lang.toolCalls > 0
            ? Math.round((lang.toolErrors / lang.toolCalls) * 100 * 100) / 100
            : 0,
      };
    });

    res.json(result);
  }),
);

// ---------------------------------------------------------------------------
// Conversations and orders over time
// ---------------------------------------------------------------------------

router.get(
  '/over-time',
  asyncHandler(async (_req, res) => {
    const sessions = await prisma.conversationSession.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        createdAt: true,
        orderConfirmed: true,
        status: true,
      },
      take: 200,
    });

    const data = sessions.map((s) => ({
      timestamp: s.createdAt,
      conversations: 1,
      confirmedOrders: s.orderConfirmed ? 1 : 0,
    }));

    res.json(data);
  }),
);

export default router;
