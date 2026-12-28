import { createClient } from '@supabase/supabase-js';
const url = process.env.EXPO_PUBLIC_SUPABASE_URL, key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const mk = () => createClient(url, key, { auth: { persistSession: false } });
const ok = (label, cond, extra = '') => { console.log(cond ? 'PASS' : 'FAIL', label, extra); if (!cond) process.exitCode = 1; };
const a = mk(), b = mk(), c = mk();
const ua = (await a.auth.signInAnonymously()), ub = (await b.auth.signInAnonymously()), uc = await c.auth.signInAnonymously();
ok('anonymous sign-in x3', !ua.error && !ub.error && !uc.error, ua.error?.message ?? ub.error?.message ?? '');
const ida = ua.data.user.id, idb = ub.data.user.id;
ok('save names (twice)', !(await a.rpc('set_my_name', { new_name: 'x' })).error && !(await a.rpc('set_my_name', { new_name: 'Аня' })).error && !(await b.rpc('set_my_name', { new_name: 'Саша' })).error);
const inv = await a.rpc('create_invite'); ok('create invite', /^[A-HJ-NP-Z2-9]{8}$/.test(inv.data ?? ''), inv.error?.message ?? '');
ok('own invite refused', (await a.rpc('accept_invite', { invite_code: inv.data })).data === 'own_invite');
ok('wrong code refused', (await b.rpc('accept_invite', { invite_code: 'ZZZZZZZZ' })).data === 'invite_not_found');
// realtime: A listens for B's post
let got = 0; const events = [];
const ch = a.channel('t').on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, (p) => { got++; events.push(p.eventType); })
  .on('postgres_changes', { event: '*', schema: 'public', table: 'couples' }, (p) => { events.push('couple:' + p.eventType); });
await new Promise((res) => ch.subscribe((s) => (s === 'SUBSCRIBED' || s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') && res(s)));
// The server needs a moment after confirming before it starts forwarding changes.
await new Promise((r) => setTimeout(r, 3000));
const acc = await b.rpc('accept_invite', { invite_code: inv.data }); ok('partner accepts', acc.data === 'ok', acc.error?.message ?? acc.data);
const ca = await a.from('couples').select('id,user_a,user_b').is('ended_at', null).maybeSingle();
ok('both see the couple', !!ca.data && !!(await b.from('couples').select('id').is('ended_at', null).maybeSingle()).data);
ok('A reads partner name', (await a.from('profiles').select('display_name').eq('id', idb).maybeSingle()).data?.display_name === 'Саша');
ok('outsider sees no couple, no profile', !(await c.from('couples').select('id').maybeSingle()).data && !(await c.from('profiles').select('id').eq('id', idb).maybeSingle()).data);
const cid = ca.data.id;
const post = await b.from('posts').insert({ couple_id: cid, author_id: idb, kind: 'note', body: 'привет' }).select('id').single();
ok('B sends a note', !post.error, post.error?.message ?? '');
ok('forged author refused', !!(await b.from('posts').insert({ couple_id: cid, author_id: ida, kind: 'kiss', body: null })).error);
ok('outsider cannot post', !!(await c.from('posts').insert({ couple_id: cid, author_id: uc.data.user.id, kind: 'kiss', body: null })).error);
ok('A lists the note', (await a.from('posts').select('body')).data?.[0]?.body === 'привет');
ok('outsider lists nothing', ((await c.from('posts').select('id')).data ?? []).length === 0);
ok('future date refused', !!(await a.rpc('set_together_since', { since: '2999-01-01' })).error);
ok('date set', !(await a.rpc('set_together_since', { since: '2026-09-16' })).error);
await new Promise((r) => setTimeout(r, 6000));
ok('realtime delivered B\'s post to A', got > 0, JSON.stringify(events));
// photos and drawings: a tiny JPEG stands in for a real picture
const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
const imagePath = `${cid}/live-check-${Date.now()}.jpg`;
const up = await b.storage.from('media').upload(imagePath, jpeg, { contentType: 'image/jpeg' });
ok('B uploads an image to the couple folder', !up.error, up.error?.message ?? '');
ok('a file of another type is refused', !!(await b.storage.from('media').upload(`${cid}/x.txt`, Buffer.from('hi'), { contentType: 'text/plain' })).error);
ok('outsider cannot upload into the folder', !!(await c.storage.from('media').upload(`${cid}/intruder.jpg`, jpeg, { contentType: 'image/jpeg' })).error);
ok('upload outside the couple folder refused', !!(await b.storage.from('media').upload(`elsewhere/x.jpg`, jpeg, { contentType: 'image/jpeg' })).error);
const photo = await b.from('posts').insert({ couple_id: cid, author_id: idb, kind: 'photo', image_path: imagePath }).select('id').single();
ok('B sends a photo post', !photo.error, photo.error?.message ?? '');
const linkA = await a.storage.from('media').createSignedUrl(imagePath, 60);
const fetched = linkA.data ? await fetch(linkA.data.signedUrl) : null;
ok('A gets a link and downloads the image', fetched?.ok === true && (await fetched.arrayBuffer()).byteLength === jpeg.length, linkA.error?.message ?? String(fetched?.status));
ok('outsider gets no link and no file', !!(await c.storage.from('media').createSignedUrl(imagePath, 60)).error && !!(await c.storage.from('media').download(imagePath)).error);
ok('the file has no public address', !(await fetch(`${url}/storage/v1/object/public/media/${imagePath}`)).ok);
ok('people cannot list leftover files', !!(await a.rpc('orphan_media', { max_files: 10 })).error);
const photoNotify = await b.functions.invoke('notify', { body: { postId: photo.data?.id } });
ok('notify accepts a photo', !photoNotify.error && typeof photoNotify.data?.sent === 'number', JSON.stringify(photoNotify.data ?? String(photoNotify.error)));
// deleting a post
const gonePath = `${cid}/live-check-gone-${Date.now()}.jpg`;
await b.storage.from('media').upload(gonePath, jpeg, { contentType: 'image/jpeg' });
const gone = await b.from('posts').insert({ couple_id: cid, author_id: idb, kind: 'drawing', image_path: gonePath }).select('id').single();
ok('partner cannot delete the post or its file', ((await a.from('posts').delete().eq('id', gone.data?.id).select('id')).data ?? []).length === 0 && ((await a.storage.from('media').remove([gonePath])).data ?? []).length === 0);
ok('author deletes the post', ((await b.from('posts').delete().eq('id', gone.data?.id).select('id')).data ?? []).length === 1);
ok('author removes the file', ((await b.storage.from('media').remove([gonePath])).data ?? []).length === 1 && !!(await a.storage.from('media').download(gonePath)).error);
const removedNotice = await b.functions.invoke('notify', { body: { removedPostId: gone.data?.id } });
ok('notify accepts a removal notice', !removedNotice.error && typeof removedNotice.data?.sent === 'number', JSON.stringify(removedNotice.data ?? String(removedNotice.error)));
ok('people cannot look up partner phones', !!(await a.rpc('partner_tokens', { author: ida })).error);
// push delivery
ok('phone registered', !(await b.rpc('register_device', { device_token: 'live-check-token-not-a-real-phone', device_platform: 'android' })).error);
ok('people cannot look up phones', !!(await a.rpc('push_targets', { post: post.data.id, author: idb })).error && !!(await a.from('device_tokens').select('token')).error);
const notified = await b.functions.invoke('notify', { body: { postId: post.data.id } });
ok('notify accepts the sender', !notified.error && typeof notified.data?.sent === 'number', JSON.stringify(notified.data ?? String(notified.error)));
const anonNotify = await mk().functions.invoke('notify', { body: { postId: post.data.id } });
ok('notify refuses a caller without a session', !!anonNotify.error);
// personal touches, reactions, the question of the day
ok('couple colour set by one, seen by the other', !(await a.rpc('set_couple_color', { new_color: 'teal' })).error && (await b.from('couples').select('color').is('ended_at', null).maybeSingle()).data?.color === 'teal');
ok('a colour outside the palette is refused', !!(await a.rpc('set_couple_color', { new_color: '#ff0000' })).error);
ok('animal and mood reach the partner', !(await a.rpc('set_my_animal', { new_animal: 'fox' })).error && !(await a.rpc('set_my_mood', { new_mood: 'miss', new_status: 'жду' })).error && (await b.from('profiles').select('animal, mood, status').eq('id', ida).maybeSingle()).data?.animal === 'fox');
const moodNotice = await a.functions.invoke('notify', { body: { mood: true } });
ok('notify accepts a mood notice', !moodNotice.error && typeof moodNotice.data?.sent === 'number', JSON.stringify(moodNotice.data ?? String(moodNotice.error)));
ok('reaction set and seen with the post', !(await a.rpc('react', { target_post: post.data.id, new_emoji: '❤️' })).error && (await b.from('posts').select('id, reactions(user_id, emoji)').eq('id', post.data.id).single()).data?.reactions?.[0]?.emoji === '❤️');
ok('outsider cannot react', !!(await c.rpc('react', { target_post: post.data.id, new_emoji: '❤️' })).error);
ok('A answers the question of the day', !(await a.rpc('answer_question', { question_no: 5, answer: 'Море' })).error);
const waitingB = (await b.rpc('question_today')).data?.[0];
ok('B sees that A answered but not what', waitingB?.partner_answered === true && waitingB?.theirs === null && waitingB?.question === 5 && !!(await b.from('question_answers').select('body')).error, JSON.stringify(waitingB));
ok('after answering B sees both; a second answer is refused', !(await b.rpc('answer_question', { question_no: 9, answer: 'Горы' })).error && (await b.rpc('question_today')).data?.[0]?.theirs === 'Море' && !!(await b.rpc('answer_question', { question_no: 9, answer: 'ещё' })).error);
// voice notes
const voicePath = `${cid}/live-check-${Date.now()}.m4a`;
const voiceUp = await a.storage.from('media').upload(voicePath, Buffer.from('not really audio, only the declared type is checked'), { contentType: 'audio/mp4' });
const voicePost = await a.from('posts').insert({ couple_id: cid, author_id: ida, kind: 'voice', image_path: voicePath, duration_ms: 4000 }).select('id, duration_ms').single();
ok('a voice note is stored with its length', !voiceUp.error && voicePost.data?.duration_ms === 4000, voiceUp.error?.message ?? voicePost.error?.message ?? '');
ok('a voice note without a length is refused', !!(await a.from('posts').insert({ couple_id: cid, author_id: ida, kind: 'voice', image_path: voicePath })).error);
// scheduled notes
const later = await a.rpc('schedule_note', { note: 'Позже', at: new Date(Date.now() + 3_600_000).toISOString() });
ok('a note is scheduled, seen by its author only', !later.error && ((await a.from('scheduled_posts').select('id')).data ?? []).length === 1 && ((await b.from('scheduled_posts').select('id')).data ?? []).length === 0, later.error?.message ?? '');
ok('a note cannot be scheduled into the past', !!(await a.rpc('schedule_note', { note: 'x', at: new Date(Date.now() - 1000).toISOString() })).error);
ok('people cannot run the delivery themselves', !!(await a.rpc('deliver_due')).error);
const delivery = await mk().functions.invoke('deliver-scheduled', { method: 'POST' });
ok('the delivery function answers and delivers nothing early', !delivery.error && typeof delivery.data?.delivered === 'number' && ((await a.from('scheduled_posts').select('id')).data ?? []).length === 1, JSON.stringify(delivery.data ?? String(delivery.error)));
ok('the author cancels the scheduled note', ((await a.from('scheduled_posts').delete().eq('id', later.data).select('id')).data ?? []).length === 1);
// Telegram link and recovery code
const linkCode = await a.rpc('create_telegram_link');
ok('a Telegram link code is issued; the bot\'s functions are closed to people', /^[0-9a-f]{32}$/.test(linkCode.data ?? '') && (await a.rpc('my_telegram_linked')).data === false && !!(await a.rpc('telegram_account', { telegram: 1 })).error && !!(await a.rpc('telegram_link_confirm', { telegram: 1 })).error, linkCode.error?.message ?? '');
const recovery = await a.functions.invoke('account-key', { method: 'POST' });
const { recoveryCredentials } = await import('../supabase/functions/_shared/recovery-code.ts');
const second = mk();
const entered = recovery.data?.code ? await second.auth.signInWithPassword(recoveryCredentials(recovery.data.code)) : null;
ok('a recovery code enters the same account from another device', entered?.data?.user?.id === ida, String(recovery.error ?? entered?.error?.message ?? ''));
ok('the device that made the code stays signed in', (await a.from('profiles').select('display_name').eq('id', ida).maybeSingle()).data?.display_name === 'Аня' && !(await a.auth.getUser()).error);
ok('account-key refuses a caller without a session', !!(await mk().functions.invoke('account-key', { method: 'POST' })).error);
ok('leave', !(await a.rpc('leave_couple')).error);
ok('after leaving nobody reaches the image', !!(await a.storage.from('media').createSignedUrl(imagePath, 60)).error && !!(await b.storage.from('media').download(imagePath)).error);
ok('after leaving nobody sees posts', ((await a.from('posts').select('id')).data ?? []).length === 0 && ((await b.from('posts').select('id')).data ?? []).length === 0);
const cron = await a.rpc('purge_expired'); ok('users cannot run purge', !!cron.error);
// deleting an account: through the server, which also removes the files at once
ok('people cannot list account files', !!(await a.rpc('account_media', { person: ida })).error);
ok('delete-account refuses a caller without a session', !!(await mk().functions.invoke('delete-account', { method: 'POST' })).error);
const delA = await a.functions.invoke('delete-account', { method: 'POST' });
ok('A deletes the account, the image of the ended couple goes with it', delA.data?.deleted === true && delA.data?.removedFiles >= 1, JSON.stringify(delA.data ?? String(delA.error)));
ok('the deleted session belongs to nobody', (await a.auth.getUser()).error?.code === 'user_not_found', String((await a.auth.getUser()).error?.code));
ok('the former partner keeps their account', (await b.from('profiles').select('display_name').eq('id', idb).maybeSingle()).data?.display_name === 'Саша');
ok('a second deletion with the dead session is refused', !!(await a.functions.invoke('delete-account', { method: 'POST' })).error);
for (const [cl, n] of [[b,'b'],[c,'c']]) { const d = await cl.functions.invoke('delete-account', { method: 'POST' }); ok('delete account ' + n, d.data?.deleted === true, JSON.stringify(d.data ?? String(d.error))); }
await a.removeAllChannels(); process.exit(process.exitCode ?? 0);
