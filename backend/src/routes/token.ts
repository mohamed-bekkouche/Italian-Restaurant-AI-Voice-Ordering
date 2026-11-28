import { Router } from 'express';
import { AccessToken } from 'livekit-server-sdk';
import { asyncHandler } from '../middleware/error';

const router = Router();

// GET /api/token?roomName=...&identity=...
// Issues a LiveKit access token so a browser can join a room where the
// restaurant assistant agent is waiting.
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const roomName = req.query.roomName as string || 'bella-napoli';
    const identity = req.query.identity as string || `customer-${Math.random().toString(36).slice(2, 9)}`;
    const language = (req.query.language as string) || 'darija';

    console.log(
      `[DIAG backend] token request: roomName=${roomName}, language=${language}`
    );

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    if (!apiKey || !apiSecret) {
      res.status(500).json({ error: 'LiveKit credentials not configured on the server' });
      return;
    }

    const at = new AccessToken(apiKey, apiSecret, { identity, ttl: '1h' });
    at.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish: true,
      canPublishData: true,
      canSubscribe: true,
    });
    // Pass the selected language as participant metadata so the agent can
    // read it before initializing the Gemini session.
    at.metadata = JSON.stringify({ language });

    console.log(
      `[DIAG backend] participant metadata set: ${at.metadata}`
    );

    const token = await at.toJwt();

    res.json({
      server_url: process.env.LIVEKIT_URL || '',
      participant_token: token,
      room: roomName,
      identity,
      language,
    });
  }),
);

export default router;
