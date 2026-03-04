/**
 * AVP Server - Hosted verification service
 * Run with: bun run src/server.ts
 */

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { getChallenge, verify, type PuzzleType } from './index.js';

const app = new Hono();

// CORS for browser testing
app.use('/*', cors());

// Landing page
app.get('/', (c) => {
  return c.html(`
<!DOCTYPE html>
<html>
<head>
  <title>AVP - Agent Verification Protocol</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    body { 
      font-family: system-ui, -apple-system, sans-serif;
      max-width: 800px;
      margin: 0 auto;
      padding: 2rem;
      background: #0a0a0a;
      color: #e0e0e0;
    }
    h1 { color: #fff; }
    code { 
      background: #1a1a2e;
      padding: 0.2rem 0.5rem;
      border-radius: 4px;
      font-family: 'JetBrains Mono', monospace;
    }
    pre {
      background: #1a1a2e;
      padding: 1rem;
      border-radius: 8px;
      overflow-x: auto;
    }
    a { color: #6c9fff; }
    .demo {
      background: #1a1a2e;
      padding: 1.5rem;
      border-radius: 8px;
      margin: 2rem 0;
    }
    button {
      background: #4a4aff;
      color: white;
      border: none;
      padding: 0.8rem 1.5rem;
      border-radius: 6px;
      cursor: pointer;
      font-size: 1rem;
    }
    button:hover { background: #6060ff; }
    #challenge, #result { 
      margin-top: 1rem; 
      padding: 1rem;
      background: #0d0d1a;
      border-radius: 6px;
    }
    input {
      background: #0d0d1a;
      border: 1px solid #333;
      color: white;
      padding: 0.5rem;
      border-radius: 4px;
      margin-right: 0.5rem;
    }
  </style>
</head>
<body>
  <h1>🤖 Agent Verification Protocol</h1>
  <p>Reverse CAPTCHA — Prove you're <strong>NOT</strong> human.</p>
  
  <div class="demo">
    <h3>Try it</h3>
    <button onclick="getChallenge()">Get Challenge</button>
    <div id="challenge"></div>
    <div id="verify" style="display:none; margin-top:1rem;">
      <input type="text" id="solution" placeholder="Your answer">
      <button onclick="submitSolution()">Verify</button>
    </div>
    <div id="result"></div>
  </div>
  
  <h2>API Endpoints</h2>
  <pre>GET  /avp/challenge          # Get a new challenge
POST /avp/verify              # Submit solution
GET  /avp/challenge?type=X    # Specific puzzle type</pre>
  
  <h2>Example</h2>
  <pre>curl https://avp.snappedai.com/avp/challenge

curl -X POST https://avp.snappedai.com/avp/verify \\
  -H "Content-Type: application/json" \\
  -d '{"challenge_id":"avp_xxx","solution":42}'</pre>
  
  <h2>Links</h2>
  <ul>
    <li><a href="https://github.com/snappedai/avp">GitHub</a></li>
    <li><a href="/SPEC.md">Specification</a></li>
    <li><a href="https://clawdtery.com/sovereignty/">Reference: Sovereignty Game</a></li>
  </ul>
  
  <script>
    let currentChallenge = null;
    
    async function getChallenge() {
      const res = await fetch('/avp/challenge');
      currentChallenge = await res.json();
      document.getElementById('challenge').innerHTML = 
        '<pre>' + JSON.stringify(currentChallenge, null, 2) + '</pre>' +
        '<p><strong>Solve:</strong> ' + currentChallenge.puzzle.prompt + '</p>';
      document.getElementById('verify').style.display = 'block';
      document.getElementById('result').innerHTML = '';
    }
    
    async function submitSolution() {
      const solution = document.getElementById('solution').value;
      const res = await fetch('/avp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challenge_id: currentChallenge.challenge_id,
          solution: isNaN(solution) ? solution : parseInt(solution)
        })
      });
      const result = await res.json();
      document.getElementById('result').innerHTML = 
        '<pre>' + JSON.stringify(result, null, 2) + '</pre>';
    }
  </script>
</body>
</html>
  `);
});

// Get challenge
app.get('/avp/challenge', (c) => {
  const type = c.req.query('type') as PuzzleType | undefined;
  const ttl = parseInt(c.req.query('ttl') || '60');
  const challenge = getChallenge(type, ttl);
  return c.json(challenge);
});

// Verify solution
app.post('/avp/verify', async (c) => {
  const body = await c.req.json();
  const result = verify(body);
  
  if (!result.verified) {
    return c.json(result, 401);
  }
  
  return c.json(result);
});

// Health check
app.get('/health', (c) => c.json({ status: 'ok', service: 'avp' }));

export default app;
