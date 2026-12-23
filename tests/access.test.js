const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const ServiceRequest = require('../src/models/ServiceRequest');
const { canTransition } = require('../src/utils/workflow');
const { connectTestDb, disconnectTestDb, createUser, tokenFor } = require('./helpers');

const api = request(app);
const root = '/api/requests';
const stats = root + '/stats/unresolved-by-category';
const detail = { category: 'Library', description: 'Cannot open the catalogue' };
let owner, student, admin, ticket;

beforeAll(async () => {
  await connectTestDb();
  owner = await createUser({ email: 'owner@test.edu' });
  student = await createUser({ email: 'student@test.edu' });
  admin = await createUser({ email: 'admin@test.edu', role: 'admin' });
});
beforeEach(async () => {
  await ServiceRequest.deleteMany({});
  ticket = await ServiceRequest.create({ ...detail, createdBy: owner.id });
});
afterAll(disconnectTestDb);

test('registration, login and profile omit the password and preserve the student role', async () => {
  const account = { email: 'new@test.edu', password: 'LabDemo123', name: 'New Student' };
  const reg = await api.post('/api/auth/register').send({ ...account, role: 'admin' }).expect(201);
  const login = await api.post('/api/auth/login').send(account).expect(200);
  const me = await api.get('/api/auth/me').auth(login.body.token, { type: 'bearer' }).expect(200);
  for (const { body } of [reg, login, me]) {
    expect(body.user).toMatchObject({ role: 'student', email: account.email });
    expect(body.user).not.toHaveProperty('password');
  }
  await api.post('/api/auth/register').send(account).expect(409);
});

test('one unique email index remains', () => {
  const indexes = User.schema.indexes().filter(([keys]) => keys.email === 1);
  expect(indexes).toHaveLength(1);
  expect(indexes[0][1].unique).toBe(true);
});

test('only the owner and an administrator can read a request by ID', async () => {
  const url = root + '/' + ticket.id;
  for (const user of [owner, admin]) {
    const res = await api.get(url).auth(tokenFor(user), { type: 'bearer' }).expect(200);
    expect(res.body.request._id).toBe(ticket.id);
  }
  const denied = await api.get(url).auth(tokenFor(student), { type: 'bearer' }).expect(403);
  expect(denied.body).not.toHaveProperty('request');
  await api.get(url).expect(401);
});

test('students cannot assign, advance or read statistics', async () => {
  const url = root + '/' + ticket.id;
  const auth = 'Bearer ' + tokenFor(owner);
  await api.patch(url + '/assign').set('Authorization', auth).send({ assignedTo: 'Desk' }).expect(403);
  await api.patch(url + '/status').set('Authorization', auth).send({ status: 'Assigned' }).expect(403);
  await api.get(stats).set('Authorization', auth).expect(403);
  expect((await ServiceRequest.findById(ticket.id)).status).toBe('Submitted');
});

test('an administrator can assign, then advance the request one step at a time', async () => {
  const url = root + '/' + ticket.id;
  const auth = 'Bearer ' + tokenFor(admin);
  const advance = status => api.patch(url + '/status').set('Authorization', auth).send({ status });
  await advance('Resolved').expect(400);
  await api.patch(url + '/assign').set('Authorization', auth).send({ assignedTo: 'Desk' }).expect(200);
  await advance('Assigned').expect(400);
  await advance('Submitted').expect(400);
  for (const next of ['In Progress', 'Resolved', 'Closed']) {
    const res = await advance(next).expect(200);
    expect(res.body.request.status).toBe(next);
  }
  await advance('Closed').expect(400);
  expect(canTransition('Unknown', 'Submitted')).toBe(false);
});

test('statistics group open requests, ignore both finished states and sort categories', async () => {
  for (const status of ['Assigned', 'In Progress', 'Resolved', 'Closed']) {
    await ServiceRequest.create({ ...detail, category: 'Facilities', createdBy: student.id, status });
  }
  const res = await api.get(stats).auth(tokenFor(admin), { type: 'bearer' }).expect(200);
  expect(res.body.data).toEqual([{ category: 'Facilities', count: 2 }, { category: 'Library', count: 1 }]);
});

test('invalid IDs return 400 and missing IDs return 404, without internal details', async () => {
  const auth = 'Bearer ' + tokenFor(admin);
  const bad = await api.get(root + '/bad-id').set('Authorization', auth).expect(400);
  expect(bad.body).toEqual({ message: expect.any(String) });
  expect(bad.body.message).not.toMatch(/CastError|ObjectId|mongoose/i);
  await api.get(root + '/000000000000000000000000').set('Authorization', auth).expect(404);
});

test('empty edits, malformed JSON and overlong descriptions give safe 400 responses', async () => {
  const auth = 'Bearer ' + tokenFor(owner);
  await api.put(root + '/' + ticket.id).set('Authorization', auth).send({}).expect(400);
  const bad = await api.post(root).set('Authorization', auth).type('json').send('{').expect(400);
  expect(bad.body).toEqual({ message: expect.any(String) });
  const long = await api.post(root).set('Authorization', auth)
    .send({ ...detail, description: 'A'.repeat(1001) }).expect(400);
  expect(long.body).toEqual({ message: expect.any(String) });
});
