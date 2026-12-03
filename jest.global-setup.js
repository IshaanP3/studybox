/**
 * Runs once in Jest's main process, before any test file starts, so every test runs on
 * Champaign's clock whatever computer runs it (the simulated weeks check daylight-saving days in
 * Champaign time). Setting process.env.TZ inside a test file doesn't work: Jest gives each test
 * file its own copy of process.env, so the change never reaches the clock.
 */
module.exports = () => {
  process.env.TZ = 'America/Chicago';
};
