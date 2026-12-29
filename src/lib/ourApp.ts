import 'server-only';
import { headers } from 'next/headers';

/**
 * This request comes from our own Android or iPhone app, so a page may leave out its website version (less to load on a
 * phone). A home-screen install looks like a normal browser here: it gets both and CSS picks one. For looks only,
 * never for a permission: anybody can send this name.
 */
export const inOurApp = async () => /AlMidrarApp/.test((await headers()).get('user-agent') ?? '');
