const { listInPostSandboxLockers } = require('../backend/services/inpostSandbox');

if (require.main === module) {
  listInPostSandboxLockers(process.argv.slice(2).join(' '))
    .then(points => console.log(JSON.stringify({ points }, null, 2)))
    .catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    });
}

module.exports = { listInPostSandboxLockers };
