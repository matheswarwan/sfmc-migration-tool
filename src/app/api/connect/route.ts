import { NextRequest, NextResponse } from 'next/server';
import { SFMCClient } from '@/lib/sfmc/SFMCClient';
import { SFMCCredentials } from '@/lib/types';

export async function POST(req: NextRequest) {
  let body: SFMCCredentials;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { clientId, clientSecret, authBaseUri, restBaseUri } = body;

  if (!clientId || !clientSecret || !authBaseUri || !restBaseUri) {
    return NextResponse.json(
      { error: 'Missing required fields: clientId, clientSecret, authBaseUri, restBaseUri' },
      { status: 400 }
    );
  }

  const client = new SFMCClient({ clientId, clientSecret, authBaseUri, restBaseUri });

  try {
    const result = await client.validateConnection();
    if (!result.valid) {
      return NextResponse.json({ error: 'Connection failed — check credentials' }, { status: 401 });
    }
    return NextResponse.json({ connected: true, orgName: result.orgName });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: `Connection error: ${message}` }, { status: 500 });
  }
}
