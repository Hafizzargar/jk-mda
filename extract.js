const fs = require('fs');
const original = fs.readFileSync('original_page_temp.tsx', 'utf8');
const startIndex = original.indexOf("{activeTab === 'drafts' && (");
const endIndex = original.lastIndexOf("    </div>\r\n  );\r\n}");
let missingChunk = original.substring(startIndex, endIndex);

// Now read YouTubeMonitorWorkspace.tsx and append the chunk
const currentFile = fs.readFileSync('apps/admin/components/newsroom/YouTubeMonitorWorkspace.tsx', 'utf8');
const currentEndIndex = currentFile.lastIndexOf("    </div>\r\n  );\r\n}");
const merged = currentFile.substring(0, currentEndIndex) + "\r\n      " + missingChunk + "\r\n    </div>\r\n  );\r\n}";
fs.writeFileSync('apps/admin/components/newsroom/YouTubeMonitorWorkspace.tsx', merged, 'utf8');