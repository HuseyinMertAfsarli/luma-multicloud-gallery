// CloudFront Function (viewer-request). Rewrites only extensionless navigation paths to the SPA entry
// point. Paths with a file extension (assets, redirect.html, images) pass through unchanged, so a
// missing JavaScript, CSS or image asset returns an error instead of HTML.
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  var last = uri.substring(uri.lastIndexOf('/') + 1);
  if (last.indexOf('.') === -1) {
    request.uri = '/index.html';
  }
  return request;
}
