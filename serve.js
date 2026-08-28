const http = require('http');
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, 'dist');
const mimeTypes = {
  '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.svg': 'image/svg+xml'
};
http.createServer((req, res) => {
  let filePath = path.join(dir, req.url === '/' ? 'index.html' : req.url.split('?')[0]);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) filePath = path.join(dir, 'index.html');
  const ext = path.extname(filePath);
  res.writeHead(200, {'Content-Type': mimeTypes[ext] || 'application/octet-stream'});
  fs.createReadStream(filePath).pipe(res);
}).listen(8081, () => console.log('Server running on http://localhost:3000'));
