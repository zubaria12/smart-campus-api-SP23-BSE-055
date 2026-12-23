// Express recognises error middleware by its four parameters.
function errorHandler(err, req, res, _next) {
  if (err.name === 'CastError') {
    return res.status(400).json({ message: 'Invalid ID' });
  }
  if (err.name === 'ValidationError') {
    return res.status(400).json({ message: 'Invalid input' });
  }
  if (err.code === 11000) {
    return res.status(409).json({ message: 'Email is already registered' });
  }

  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    console.error(err);
    return res.status(500).json({ message: 'Internal server error' });
  }
  const message = err.type === 'entity.parse.failed' ? 'Invalid JSON' : 'Invalid request';
  return res.status(status).json({ message });
}

module.exports = errorHandler;
