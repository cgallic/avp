/**
 * Agent Verification Protocol (AVP) v1.0
 * Reverse CAPTCHA - Prove you're NOT human
 */

import { createHash, randomBytes } from 'crypto';

// Types
export type PuzzleType = 
  | 'arithmetic' 
  | 'sequence' 
  | 'code_trace' 
  | 'string_analysis' 
  | 'json_extract' 
  | 'base_convert' 
  | 'bitwise' 
  | 'modular';

export interface Puzzle {
  type: PuzzleType;
  prompt: string;
  format: 'integer' | 'string';
}

export interface Challenge {
  challenge_id: string;
  puzzle: Puzzle;
  ttl: number;
  issued_at: string;
}

export interface ChallengeWithAnswer extends Challenge {
  answer: string | number;
}

export interface VerifyRequest {
  challenge_id: string;
  solution: string | number;
  agent_meta?: {
    name?: string;
    version?: string;
    framework?: string;
  };
}

export interface VerifyResponse {
  verified: boolean;
  token?: string;
  expires_at?: string;
  error?: string;
  message?: string;
}

// Challenge store (in-memory, use Redis in production)
const challenges = new Map<string, { answer: string | number; expires: number }>();

// Utility functions
function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function generateId(): string {
  return `avp_${randomBytes(8).toString('hex')}`;
}

function generateToken(): string {
  return `avp_token_${randomBytes(16).toString('hex')}`;
}

// Puzzle generators
const puzzleGenerators: Record<PuzzleType, () => { prompt: string; answer: string | number; format: 'integer' | 'string' }> = {
  arithmetic: () => {
    const a = randomInt(10, 99);
    const b = randomInt(10, 99);
    const c = randomInt(2, 12);
    const answer = (a + b) * c;
    return {
      prompt: `Calculate: (${a} + ${b}) × ${c}`,
      answer,
      format: 'integer'
    };
  },

  sequence: () => {
    // Triangular numbers, squares, or simple arithmetic progressions
    const patterns = [
      // Triangular: n(n+1)/2
      () => {
        const start = randomInt(1, 5);
        const seq = [];
        for (let n = start; n < start + 5; n++) {
          seq.push((n * (n + 1)) / 2);
        }
        const answer = ((start + 5) * (start + 6)) / 2;
        return { seq, answer };
      },
      // Squares
      () => {
        const start = randomInt(2, 6);
        const seq = [];
        for (let n = start; n < start + 5; n++) {
          seq.push(n * n);
        }
        const answer = (start + 5) * (start + 5);
        return { seq, answer };
      },
      // Arithmetic progression
      () => {
        const start = randomInt(1, 10);
        const diff = randomInt(3, 7);
        const seq = [];
        for (let i = 0; i < 5; i++) {
          seq.push(start + i * diff);
        }
        const answer = start + 5 * diff;
        return { seq, answer };
      }
    ];
    const { seq, answer } = patterns[randomInt(0, patterns.length - 1)]();
    return {
      prompt: `What comes next: ${seq.join(', ')}, ?`,
      answer,
      format: 'integer'
    };
  },

  code_trace: () => {
    const variants = [
      // reduce with multiplication
      () => {
        const start = randomInt(1, 5);
        const end = randomInt(start + 2, start + 5);
        const init = randomInt(1, 4);
        let result = init;
        for (let i = start; i < end; i++) {
          result *= i;
        }
        return {
          prompt: `What does this output?\nreduce(lambda a, b: a * b, range(${start}, ${end}), ${init})`,
          answer: result
        };
      },
      // sum with filter
      () => {
        const limit = randomInt(8, 15);
        const answer = Array.from({ length: limit }, (_, i) => i)
          .filter(x => x % 2 === 0)
          .reduce((a, b) => a + b, 0);
        return {
          prompt: `What does this output?\nsum(x for x in range(${limit}) if x % 2 == 0)`,
          answer
        };
      },
      // list comprehension length
      () => {
        const limit = randomInt(10, 20);
        const mod = randomInt(2, 5);
        const answer = Array.from({ length: limit }, (_, i) => i).filter(x => x % mod === 0).length;
        return {
          prompt: `What does this output?\nlen([x for x in range(${limit}) if x % ${mod} == 0])`,
          answer
        };
      }
    ];
    const { prompt, answer } = variants[randomInt(0, variants.length - 1)]();
    return { prompt, answer, format: 'integer' as const };
  },

  string_analysis: () => {
    const words = ['Mississippi', 'Tennessee', 'Massachusetts', 'Connecticut', 'Pennsylvania', 'California', 'Alabama'];
    const word = words[randomInt(0, words.length - 1)];
    const letters = 'aeiou';
    const letter = letters[randomInt(0, letters.length - 1)];
    const answer = word.toLowerCase().split('').filter(c => c === letter).length;
    return {
      prompt: `How many times does '${letter}' appear in '${word}'?`,
      answer,
      format: 'integer'
    };
  },

  json_extract: () => {
    const keys = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'];
    const key = keys[randomInt(0, keys.length - 1)];
    const values: Record<string, number> = {};
    for (const k of keys) {
      values[k] = randomInt(100, 999);
    }
    const json = JSON.stringify({ data: { values } });
    return {
      prompt: `Extract data.values.${key} from:\n${json}`,
      answer: values[key],
      format: 'integer'
    };
  },

  base_convert: () => {
    const num = randomInt(100, 500);
    const answer = num.toString(16).toUpperCase();
    return {
      prompt: `Convert ${num} to hexadecimal (uppercase)`,
      answer,
      format: 'string'
    };
  },

  bitwise: () => {
    const a = randomInt(20, 100);
    const b = randomInt(10, 50);
    const ops = [
      { name: 'XOR', fn: (x: number, y: number) => x ^ y },
      { name: 'AND', fn: (x: number, y: number) => x & y },
      { name: 'OR', fn: (x: number, y: number) => x | y }
    ];
    const op = ops[randomInt(0, ops.length - 1)];
    return {
      prompt: `Calculate: ${a} ${op.name} ${b} (bitwise)`,
      answer: op.fn(a, b),
      format: 'integer'
    };
  },

  modular: () => {
    const a = randomInt(100, 300);
    const b = randomInt(20, 100);
    const m = randomInt(7, 17);
    return {
      prompt: `Calculate: (${a} + ${b}) mod ${m}`,
      answer: (a + b) % m,
      format: 'integer'
    };
  }
};

/**
 * Generate a new AVP challenge
 */
export function generateChallenge(type?: PuzzleType, ttl: number = 60): ChallengeWithAnswer {
  const puzzleType = type || (['arithmetic', 'sequence', 'bitwise', 'modular'] as PuzzleType[])[randomInt(0, 3)];
  const { prompt, answer, format } = puzzleGenerators[puzzleType]();
  
  const challenge: ChallengeWithAnswer = {
    challenge_id: generateId(),
    puzzle: { type: puzzleType, prompt, format },
    ttl,
    issued_at: new Date().toISOString(),
    answer
  };
  
  // Store for verification
  challenges.set(challenge.challenge_id, {
    answer,
    expires: Date.now() + ttl * 1000
  });
  
  return challenge;
}

/**
 * Get challenge without answer (for API response)
 */
export function getChallenge(type?: PuzzleType, ttl?: number): Challenge {
  const { answer, ...challenge } = generateChallenge(type, ttl);
  return challenge;
}

/**
 * Verify a challenge response
 */
export function verify(request: VerifyRequest): VerifyResponse {
  const stored = challenges.get(request.challenge_id);
  
  if (!stored) {
    return {
      verified: false,
      error: 'challenge_not_found',
      message: 'Invalid or already-used challenge_id'
    };
  }
  
  // Single use - delete immediately
  challenges.delete(request.challenge_id);
  
  if (Date.now() > stored.expires) {
    return {
      verified: false,
      error: 'challenge_expired',
      message: 'Challenge TTL exceeded'
    };
  }
  
  // Normalize and compare
  const expected = String(stored.answer).toLowerCase().trim();
  const provided = String(request.solution).toLowerCase().trim();
  
  if (expected !== provided) {
    return {
      verified: false,
      error: 'invalid_solution',
      message: 'The provided solution is incorrect'
    };
  }
  
  const token = generateToken();
  const expiresAt = new Date(Date.now() + 3600000).toISOString(); // 1 hour
  
  return {
    verified: true,
    token,
    expires_at: expiresAt
  };
}

/**
 * Solve a puzzle (for agents)
 */
export function solve(puzzle: Puzzle): string | number {
  // This is a reference solver - real agents should reason about the puzzle
  const { type, prompt } = puzzle;
  
  switch (type) {
    case 'arithmetic': {
      const match = prompt.match(/\((\d+) \+ (\d+)\) × (\d+)/);
      if (match) return (parseInt(match[1]) + parseInt(match[2])) * parseInt(match[3]);
      break;
    }
    case 'bitwise': {
      const match = prompt.match(/(\d+) (XOR|AND|OR) (\d+)/);
      if (match) {
        const [, a, op, b] = match;
        const na = parseInt(a), nb = parseInt(b);
        if (op === 'XOR') return na ^ nb;
        if (op === 'AND') return na & nb;
        if (op === 'OR') return na | nb;
      }
      break;
    }
    case 'modular': {
      const match = prompt.match(/\((\d+) \+ (\d+)\) mod (\d+)/);
      if (match) return (parseInt(match[1]) + parseInt(match[2])) % parseInt(match[3]);
      break;
    }
    case 'base_convert': {
      const match = prompt.match(/Convert (\d+) to hexadecimal/);
      if (match) return parseInt(match[1]).toString(16).toUpperCase();
      break;
    }
    // Other types require actual reasoning
    default:
      throw new Error(`Puzzle type '${type}' requires agent reasoning`);
  }
  
  throw new Error('Could not solve puzzle');
}

// Export for CommonJS compatibility
export default { generateChallenge, getChallenge, verify, solve };
