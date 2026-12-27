/**
 * RUANG SEKRETARIS OSIM — Google Apps Script backend
 * Login dan identitas pengguna divalidasi ke backend Ruang OSIM yang sudah ada.
 * Jalankan setupDatabase() sekali dari editor Apps Script, lalu deploy sebagai Web App.
 */
const APP = {
  name: 'Ruang Sekretaris OSIM',
  timezone: 'Asia/Jakarta',
  osimApiUrl: 'https://script.google.com/macros/s/AKfycbwmxoA12TqIIB80Z3ddbM9w8tZbhOiaZquJ0Vr4BiiGgyc_BNT3JjtBnJpMwyBQ0M6pVg/exec',
  photoRetentionDays: 365,
  maxActivityPhotoBytes: 2500000,
  maxBrandAssetBytes: 4 * 1024 * 1024,
  appFolderName: 'Ruang Sekretaris OSIM',
  proposalTemplateUrl: 'https://api.github.com/repos/ahmadabdurahmanalwahab-png/ruang-sekre-/git/blobs/45430287be0344abf5794ed02abbc6de5d9dfafb',
  proposalTemplateProperty: 'PROPOSAL_TEMPLATE_DOC_ID'
};
const SCHEMA = {
  Settings: ['setting_key','setting_value','value_type','description','updated_at','updated_by'],
  Categories: ['category_id','name','sort_order','status','created_at','updated_at'],
  Templates: ['template_id','name','doc_type','category_id','description','version','status','config_json','created_at','updated_at','updated_by'],
  Template_Sections: ['section_id','template_id','section_key','title','sort_order','is_optional','config_json','status'],
  Template_Fields: ['field_id','template_id','section_key','field_key','label','input_type','default_value','is_editable','is_required','sort_order','options_json','config_json','status','created_at','updated_at','updated_by'],
  Template_Versions: ['version_id','template_id','version','snapshot_json','created_at','created_by','note'],
  Documents: ['document_id','title','doc_type','template_id','category_id','activity_name','academic_year','status','content_file_id','google_doc_id','archive_doc_id','workspace_file_id','workspace_file_url','owner_user_id','owner_name','created_at','updated_at','archived_at'],
  Document_Versions: ['version_id','document_id','version_no','content_file_id','created_at','created_by','note'],
  Assets: ['asset_id','file_name','mime_type','size_bytes','drive_file_id','purpose','document_id','uploaded_by','uploaded_at','expires_at','embedded_document_id','cleanup_status','is_active','deleted_at'],
  App_Content: ['content_key','page_key','content_value','value_type','asset_id','updated_at','updated_by'],
  App_Content_Versions: ['version_id','content_key','content_value','asset_id','created_at','created_by'],
  Export_Log: ['export_id','document_id','format','drive_file_id','file_name','created_at','created_by','status'],
  Activity_Log: ['log_id','actor_user_id','actor_username','action','module','record_id','summary','timestamp'],
  Backup_Log: ['backup_id','backup_type','drive_file_id','created_by','created_at','status','notes'],
  Managed_File_Trash: ['file_id','file_name','original_folder_id','original_folder_path','trashed_at','trashed_by','document_id','previous_document_status','asset_id','previous_asset_active','status','restored_at','restored_by']
};

function doGet(e) {
  const action=String(e&&e.parameter&&e.parameter.action||'');
  if(action==='publicBranding')return json_({ok:true,data:publicBranding_()});
  return json_({ok:true, app:APP.name, status:'online', timestamp:new Date().toISOString()});
}
function publicBranding_(){
  const all=getBranding_();
  const allowed=['app_name','subtitle','login_title','login_description','login_visual_title','login_visual_description','dashboard_title','dashboard_description','rules_title','rules_description','page404_title','page404_description','sidebar_org_name','workspace_name'];
  const out={};allowed.forEach(k=>{if(Object.prototype.hasOwnProperty.call(all,k))out[k]=all[k];});
  const imageKeys=['sidebar_logo_asset_id','cover_logo_asset_id','login_visual_asset_id','dashboard_hero_asset_id','page404_asset_id','workspace_logo_asset_id'];
  imageKeys.forEach(function(key){
    const id=String(all[key]||'');if(!id)return;
    const asset=findById_('Assets','asset_id',id);
    if(!asset||asset.purpose!=='brand_asset'||asset.is_active==='FALSE'||!asset.drive_file_id)return;
    const blob=DriveApp.getFileById(asset.drive_file_id).getBlob();
    if(blob.getBytes().length>1500000)return;
    out[key]=id;out[key+'_data']='data:'+asset.mime_type+';base64,'+Utilities.base64Encode(blob.getBytes());
  });
  return out;
}
function doPost(e) {
  try {
    const req = parseRequest_(e);
    const action = String(req.action || '');
    const dispatch = function(){
      switch (action) {
        case 'init': return init_(req);
        case 'listTemplates': return listTemplates_(req);
        case 'getTemplateSchema': return getTemplateSchemaAction_(req);
        case 'saveTemplateSchema': return saveTemplateSchema_(req);
        case 'listManagedFiles': return listManagedFiles_(req);
        case 'trashManagedFile': return trashManagedFile_(req);
        case 'restoreManagedFile': return restoreManagedFile_(req);
        case 'listDocuments': return listDocuments_(req);
        case 'getDocument': return getDocument_(req);
        case 'saveDocument': return saveDocument_(req);
        case 'archiveDocument': return archiveDocument_(req);
        case 'uploadActivityPhoto': return uploadActivityPhoto_(req);
        case 'getAsset': return getAsset_(req);
        case 'listAssets': return listAssets_(req);
        case 'uploadBrandAsset': return uploadBrandAsset_(req);
        case 'exportGoogleDoc': return exportGoogleDocAction_(req);
        case 'exportFile': return exportFile_(req);
        case 'saveBranding': return saveBranding_(req);
        case 'importTemplate': return importTemplate_(req);
        case 'updateTemplate': return updateTemplate_(req);
        default: throw new Error('Aksi Ruang Sekretaris OSIM tidak dikenal.');
      }
    };
    const mutating=['saveDocument','archiveDocument','uploadActivityPhoto','uploadBrandAsset','exportGoogleDoc','exportFile','saveBranding','importTemplate','updateTemplate','saveTemplateSchema','trashManagedFile','restoreManagedFile'].indexOf(action)>=0;
    const data=mutating?withScriptLock_(dispatch):dispatch();
    return json_({ok:true,data:data});
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    return json_({ok:false,error:safeError_(err)});
  }
}

function setupDatabase() {
  const props = PropertiesService.getScriptProperties();
  let spreadsheetId = props.getProperty('DB_SPREADSHEET_ID');
  let ss;
  if (spreadsheetId) {
    ss = SpreadsheetApp.openById(spreadsheetId);
  } else {
    ss = SpreadsheetApp.create('Ruang Sekretaris OSIM');
    spreadsheetId = ss.getId();
    props.setProperty('DB_SPREADSHEET_ID', spreadsheetId);
  }
  Object.keys(SCHEMA).forEach(function(name) {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    const headers = SCHEMA[name];
    if (sh.getLastRow() === 0 || sh.getRange(1,1,1,Math.max(1,sh.getLastColumn())).getValues()[0].every(v => !String(v || '').trim())) {
      sh.getRange(1,1,1,headers.length).setValues([headers]);
    }
    sh.setFrozenRows(1);
    sh.getRange(1,1,1,headers.length).setBackground('#4D9B8C').setFontColor('#FFFFFF').setFontWeight('bold').setWrap(true);
    sh.autoResizeColumns(1,headers.length);
  });
  // Hapus sheet kosong bawaan hanya setelah seluruh sheet aplikasi tersedia.
  ensureFolderTree_();
  seedDefaults_();
  ss.getSheets().forEach(sh => { if (!Object.prototype.hasOwnProperty.call(SCHEMA, sh.getName()) && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh); });
  installPhotoCleanupTrigger();
  Logger.log('Spreadsheet Ruang Sekretaris OSIM: ' + ss.getUrl());
  return {spreadsheet_url:ss.getUrl(), spreadsheet_id:ss.getId(), folders_ready:true, trigger_installed:true};
}

function migrateTemplateV2() {
  const ss=getDb_();
  ['Template_Fields','Template_Versions'].forEach(function(name){
    let sh=ss.getSheetByName(name);
    if(!sh)sh=ss.insertSheet(name);
    const headers=SCHEMA[name];
    if(sh.getLastRow()===0||sh.getRange(1,1,1,Math.max(1,sh.getLastColumn())).getValues()[0].every(v=>!String(v||'').trim())){
      sh.getRange(1,1,1,headers.length).setValues([headers]);
    }else{
      const current=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(String);
      const missing=headers.filter(h=>current.indexOf(h)<0);
      if(missing.length)sh.getRange(1,current.length+1,1,missing.length).setValues([missing]);
    }
    sh.setFrozenRows(1);
  });
  return {spreadsheet_id:ss.getId(),sheets:['Template_Fields','Template_Versions'],seed_required:true};
}

function migrateAdminFileTrash() {
  const ss=getDb_();const name='Managed_File_Trash';let sh=ss.getSheetByName(name);
  if(!sh)sh=ss.insertSheet(name);
  const headers=SCHEMA[name];
  if(sh.getLastRow()===0||sh.getRange(1,1,1,Math.max(1,sh.getLastColumn())).getValues()[0].every(v=>!String(v||'').trim())){
    sh.getRange(1,1,1,headers.length).setValues([headers]);
  }else{
    const current=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(String);
    const missing=headers.filter(h=>current.indexOf(h)<0);
    if(missing.length)sh.getRange(1,current.length+1,1,missing.length).setValues([missing]);
  }
  sh.setFrozenRows(1);
  return {spreadsheet_id:ss.getId(),sheet:name,headers:headers.length};
}

function installPhotoCleanupTrigger() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'cleanupExpiredActivityPhotos').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'backupSecretaryDatabase').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('cleanupExpiredActivityPhotos').timeBased().everyDays(1).atHour(3).create();
  ScriptApp.newTrigger('backupSecretaryDatabase').timeBased().everyDays(1).atHour(2).create();
  return 'Backup database harian dan pemeliharaan retensi foto dijadwalkan.';
}

function seedDefaults_() {
  const now = new Date().toISOString();
  upsertByKey_('Categories','category_id',{category_id:'activity',name:'Dokumen Kegiatan',sort_order:1,status:'active',created_at:now,updated_at:now});
  const proposalConfig = {doc_type:'proposal',page_size:'A4',orientation:'portrait',sections:['cover','opening','introduction','goals','implementation','committee','budget','closing','approval']};
  const lpjConfig = {doc_type:'lpj',page_size:'A4',orientation:'portrait',sections:['cover','identity','introduction','execution','results','finance','documentation','closing','approval']};
  upsertTemplate_({template_id:'proposal-osim-v1',name:'Proposal',doc_type:'proposal',category_id:'activity',description:'Template proposal kegiatan OSIM berdasarkan contoh Proposal Class Meeting 2026/2027.',version:'1.0',status:'active',config_json:JSON.stringify(proposalConfig),created_at:now,updated_at:now,updated_by:'system'});
  upsertTemplate_({template_id:'lpj-osim-draft-v1',name:'LPJ',doc_type:'lpj',category_id:'activity',description:'Kerangka awal LPJ terpisah; sesuaikan dengan contoh LPJ resmi yang digunakan OSIM.',version:'1.0',status:'active',config_json:JSON.stringify(lpjConfig),created_at:now,updated_at:now,updated_by:'system'});
  const defaults = {
    app_name:'Ruang Sekretaris OSIM', workspace_name:'Ruang OSIM', subtitle:'MAN 1 MESUJI · SECRETARY WORKSPACE',
    login_title:'Masuk ke ruang kerja sekretaris', dashboard_title:'Ruang Kerja Sekretaris',
    dashboard_description:'Pusat penyusunan, pengelolaan, dan pengarsipan dokumen OSIM MAN 1 Mesuji.',
    page404_title:'Halaman tidak ditemukan'
  };
  Object.keys(defaults).forEach(k => upsertSetting_(k,defaults[k],'text','Konten dasar aplikasi.','system'));
  return true;
}

function init_(req) {
  const actor = authUser_(req.token);
  const categories = readRows_('Categories').filter(r => r.status !== 'archived');
  const templateSections=readRows_('Template_Sections');const templateFields=readRows_('Template_Fields');
  const templates = readRows_('Templates').filter(r => r.status === 'active').map(t=>templateForClient_(t,templateSections,templateFields));
  const docs = readRows_('Documents').filter(r => r.status !== 'archived');
  return {user:actor, categories:categories, templates:templates, branding:getBranding_(), stats:{documents:docs.length,templates:templates.length}};
}
function listTemplates_(req){authUser_(req.token);const sections=readRows_('Template_Sections');const fields=readRows_('Template_Fields');return readRows_('Templates').filter(r=>r.status!=='archived').map(t=>templateForClient_(t,sections,fields));}
function getTemplateSchemaAction_(req){
  authUser_(req.token);
  const id=String(req.template_id||'');
  const row=findById_('Templates','template_id',id);
  if(!row)throw new Error('Template tidak ditemukan.');
  return templateForClient_(row);
}
function templateForClient_(t,allSections,allFields){
  let config={};try{config=JSON.parse(t.config_json||'{}');}catch(_){}
  allSections=allSections||readRows_('Template_Sections');allFields=allFields||readRows_('Template_Fields');
  const sections=allSections.filter(s=>String(s.template_id)===String(t.template_id)&&s.status!=='archived').sort((a,b)=>Number(a.sort_order)-Number(b.sort_order)).map(function(s){
    let section={};try{section=JSON.parse(s.config_json||'{}');}catch(_){}
    const fields=allFields.filter(f=>String(f.template_id)===String(t.template_id)&&String(f.section_key)===String(s.section_key)&&f.status!=='archived').sort((a,b)=>Number(a.sort_order)-Number(b.sort_order)).map(function(f){
      let options=[],fieldConfig={};try{options=JSON.parse(f.options_json||'[]');}catch(_){}
      try{fieldConfig=JSON.parse(f.config_json||'{}');}catch(_){}
      let defaultValue=f.default_value;
      if(typeof defaultValue==='string'&&/^[\[{]/.test(defaultValue)){try{defaultValue=JSON.parse(defaultValue);}catch(_){}}
      return Object.assign(fieldConfig,{key:f.field_key,label:f.label,input_type:f.input_type,default_value:defaultValue,is_editable:f.is_editable!=='FALSE',is_required:f.is_required==='TRUE',options:options});
    });
    return Object.assign(section,{key:s.section_key,title:s.title,optional:s.is_optional==='true',fields:fields});
  });
  return {template_id:t.template_id,name:t.name,doc_type:t.doc_type,category_id:t.category_id,description:t.description,version:t.version,status:t.status,schema_version:Number(config.schema_version||config.template_schema_version||1),config:config,sections:sections.length?sections:(Array.isArray(config.sections)?config.sections:[])};
}
function listDocuments_(req) {
  authUser_(req.token);
  const q = String(req.q || '').toLowerCase().trim();
  const includeArchived = req.include_archived === true || String(req.include_archived) === 'true';
  const limit = Math.min(Math.max(Number(req.limit) || 100,1),300);
  const offset = Math.max(Number(req.offset) || 0,0);
  let rows = readRows_('Documents');
  rows = rows.filter(r => r.status !== 'deleted');
  if (!includeArchived) rows = rows.filter(r => r.status !== 'archived');
  if (q) rows = rows.filter(r => [r.title,r.activity_name,r.doc_type,r.academic_year].join(' ').toLowerCase().includes(q));
  rows.sort((a,b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  return {items:rows.slice(offset,offset+limit).map(publicDocument_),total:rows.length,limit:limit,offset:offset,has_more:offset+limit<rows.length};
}
function getDocument_(req) {
  const actor = authUser_(req.token);
  const id = String(req.document_id || '');
  const row = findById_('Documents','document_id',id);
  if (!row||row.status==='deleted') throw new Error('Dokumen tidak ditemukan atau sudah dipindahkan ke Sampah.');
  const content = readJsonFile_(row.content_file_id);
  (content.sections||[]).forEach(function(section){
    (section.images||[]).forEach(function(image){
      if(!image.asset_id)return;
      const asset=findById_('Assets','asset_id',String(image.asset_id));
      if(asset){image.archive_doc_id=String(asset.embedded_document_id||'');image.source_expires_at=String(asset.expires_at||'');image.source_deleted=asset.is_active==='FALSE'||!asset.drive_file_id;}
    });
  });
  audit_(actor,'open','Documents',id,'Dokumen dibuka.');
  return {document:Object.assign(publicDocument_(row),content)};
}
function saveDocument_(req) {
  const actor = authUser_(req.token);
  const doc = req.document;
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.sections)) throw new Error('Struktur dokumen tidak valid.');
  if (!String(doc.title || '').trim()) throw new Error('Judul dokumen wajib diisi.');
  if (doc.sections.length > 80) throw new Error('Jumlah bagian dokumen terlalu banyak.');
  const id = String(doc.document_id || Utilities.getUuid());
  const existing = findById_('Documents','document_id',id);
  if(existing&&existing.status==='deleted')throw new Error('Dokumen berada di Sampah Drive. Pulihkan file terlebih dahulu sebelum mengubahnya.');
  const now = new Date().toISOString();
  const normalizedSections=applyTemplateSchemaToDocument_(doc);
  const safeSections = normalizedSections.map(function(section){
    const safe = Object.assign({}, section);
    safe.images = (section.images || []).map(function(image){
      return {id:String(image.id||''),asset_id:String(image.asset_id||''),file_name:String(image.file_name||''),caption:String(image.caption||''),expires_at:String(image.expires_at||''),status:String(image.status||'')};
    });
    return safe;
  });
  const content = {sections:safeSections,doc_type:String(doc.doc_type||'proposal'),template_id:String(doc.template_id||''),template_schema_version:Number(doc.template_schema_version||1),activity_name:String(doc.activity_name||''),academic_year:String(doc.academic_year||''),title:String(doc.title||'')};
  const json = JSON.stringify(content);
  if (json.length > 450000) throw new Error('Isi dokumen terlalu besar. Kurangi ukuran teks atau jumlah tabel. Foto disimpan terpisah di Drive.');
  const folder = folderByName_('02 - Dokumen Aktif');
  let contentFileId = existing ? existing.content_file_id : '';
  if (contentFileId) {
    const previousUpdated = existing && existing.updated_at ? new Date(existing.updated_at).getTime() : 0;
    // Version snapshots are throttled to once per 30 minutes per document,
    // avoiding one backup file for every 45-second autosave cycle.
    if (previousUpdated && Date.now() - previousUpdated >= 30 * 60 * 1000) {
      const oldFile = DriveApp.getFileById(contentFileId);
      const versions = readRows_('Document_Versions').filter(v => String(v.document_id) === id);
      const versionNo = versions.length + 1;
      const snapshot = folderByName_('05 - Backup').createFile('Dokumen-' + id + '-v' + versionNo + '.json', oldFile.getBlob().getDataAsString('UTF-8'), MimeType.PLAIN_TEXT);
      appendObject_('Document_Versions',{version_id:Utilities.getUuid(),document_id:id,version_no:versionNo,content_file_id:snapshot.getId(),created_at:now,created_by:actor.user_id,note:'Snapshot otomatis sebelum perubahan setelah interval 30 menit.'});
    }
    DriveApp.getFileById(contentFileId).setContent(json);
  } else {
    const file = folder.createFile('Draft-' + id + '.json',json,MimeType.PLAIN_TEXT);
    contentFileId = file.getId();
  }
  const row = {
    document_id:id,title:String(doc.title),doc_type:String(doc.doc_type||'proposal'),template_id:String(doc.template_id||''),category_id:String(doc.category_id||'activity'),activity_name:String(doc.activity_name||''),academic_year:String(doc.academic_year||''),status:existing?existing.status:'draft',content_file_id:contentFileId,
    google_doc_id:existing?existing.google_doc_id:'',archive_doc_id:existing?existing.archive_doc_id:'',workspace_file_id:existing?existing.workspace_file_id:'',workspace_file_url:existing?existing.workspace_file_url:'',owner_user_id:existing?existing.owner_user_id:actor.user_id,owner_name:existing?existing.owner_name:(actor.display_name||actor.username),created_at:existing?existing.created_at:now,updated_at:now,archived_at:''
  };
  upsertByKey_('Documents','document_id',row);
  audit_(actor,existing?'autosave':'create','Documents',id,'Dokumen disimpan melalui editor.');
  return {document_id:id,updated_at:now,status:row.status};
}
function applyTemplateSchemaToDocument_(doc){
  const schemaSections=readRows_('Template_Sections').filter(s=>String(s.template_id)===String(doc.template_id)&&s.status!=='archived').sort((a,b)=>Number(a.sort_order)-Number(b.sort_order));
  const schemaFields=readRows_('Template_Fields').filter(f=>String(f.template_id)===String(doc.template_id)&&f.status!=='archived');
  if(!schemaFields.length)return doc.sections;
  const incoming={};doc.sections.forEach(s=>{incoming[String(s.key||'')]=s;});
  return schemaSections.map(function(section){
    let sectionConfig={};try{sectionConfig=JSON.parse(section.config_json||'{}');}catch(_){}
    const source=incoming[String(section.section_key)]||{};
    const submitted={};sectionFields_(source).forEach(f=>{submitted[String(f.key||f.field_key||'')]=f;});
    const fields=schemaFields.filter(f=>String(f.section_key)===String(section.section_key)&&f.status!=='archived').sort((a,b)=>Number(a.sort_order)-Number(b.sort_order)).map(function(def){
      let config={};let options=[];try{config=JSON.parse(def.config_json||'{}');}catch(_){}
      try{options=JSON.parse(def.options_json||'[]');}catch(_){}
      const defaultValue=parseTemplateValue_(def.default_value);
      const incomingField=submitted[String(def.field_key)]||{};
      let value=def.is_editable==='FALSE'?defaultValue:(Object.prototype.hasOwnProperty.call(incomingField,'value')?incomingField.value:defaultValue);
      if(['budget_repeater','budget-repeater'].indexOf(def.input_type)>=0)value=(Array.isArray(value)?value:[]).map(row=>{
        const amount=row.amount===''||row.amount==null?'':Number(row.amount);
        if(amount!==''&&(!Number.isFinite(amount)||amount<0))throw new Error('Nominal RAB harus berupa angka nol atau lebih.');
        return {group:String(row.group||''),item:String(row.item||''),amount:amount};
      });
      else if(def.input_type==='repeater'){
        const columns=Array.isArray(config.item_fields)?config.item_fields:(Array.isArray(config.columns)?config.columns:[]);
        const keys=columns.map(c=>typeof c==='string'?c:String(c.key||'')).filter(Boolean);
        if(keys.length&&Array.isArray(value))value=value.map(row=>{const clean={};keys.forEach(k=>clean[k]=row&&Object.prototype.hasOwnProperty.call(row,k)?row[k]:'');return clean;});
        else if(!Array.isArray(value))value=[];
      }
      const empty=value===null||value===undefined||(typeof value==='string'&&!value.trim())||(Array.isArray(value)&&value.length===0);
      if(def.is_required==='TRUE'&&empty)throw new Error('Isian wajib diisi: '+String(def.label||def.field_key)+'.');
      return {key:def.field_key,label:def.label,input_type:def.input_type,value:value,is_editable:def.is_editable!=='FALSE',is_required:def.is_required==='TRUE',options:options,config:config};
    });
    return Object.assign({},source,sectionConfig,{key:section.section_key,title:section.title,fields:fields});
  });
}
function parseTemplateValue_(value){
  if(typeof value!=='string')return value;
  if(/^[\[{]/.test(value)){try{return JSON.parse(value);}catch(_){}}
  return value;
}
function archiveDocument_(req) {
  const actor = authUser_(req.token);
  const id = String(req.document_id || '');
  const row = findById_('Documents','document_id',id);
  if (!row||row.status==='deleted') throw new Error('Dokumen tidak ditemukan atau sudah dipindahkan ke Sampah.');
  row.status='archived';row.archived_at=new Date().toISOString();row.updated_at=row.archived_at;
  upsertByKey_('Documents','document_id',row);
  audit_(actor,'archive','Documents',id,'Dokumen diarsipkan.');
  return {archived:true,document_id:id};
}

function uploadActivityPhoto_(req) {
  const actor = authUser_(req.token);
  if (actor.role_id !== 'secretary' && actor.role_id !== 'super_admin') throw new Error('Hanya Sekretaris dan Super Admin yang dapat mengunggah foto kegiatan.');
  if (String(req.purpose || '') !== 'lpj_activity_photo') throw new Error('Unggahan ini bukan foto dokumentasi LPJ.');
  const documentId = String(req.document_id || '');
  const doc = findById_('Documents','document_id',documentId);
  if (!doc || doc.doc_type !== 'lpj') throw new Error('Foto kegiatan hanya dapat ditambahkan ke dokumen LPJ.');
  const name = safeFileName_(req.file_name || 'foto-kegiatan.jpg');
  const mime = String(req.mime_type || '').toLowerCase();
  if (mime !== 'image/jpeg') throw new Error('Foto harus dikompresi menjadi JPEG sebelum diunggah.');
  const encoded = String(req.base64 || '');
  if (!encoded || encoded.length * .75 > APP.maxActivityPhotoBytes) throw new Error('Foto melebihi batas 2,5 MB setelah kompresi.');
  const bytes = Utilities.base64Decode(encoded);
  if (!bytes.length || bytes.length > APP.maxActivityPhotoBytes) throw new Error('Data foto tidak valid atau terlalu besar.');
  if (bytes.length < 3 || bytes[0] !== -1 || bytes[1] !== -40 || bytes[2] !== -1) throw new Error('Isi file tidak terdeteksi sebagai JPEG yang valid.');
  const now = new Date();
  const expires = new Date(now.getTime() + APP.photoRetentionDays * 86400000);
  const file = folderByName_('LPJ - Foto Kegiatan Sementara').createFile(Utilities.newBlob(bytes,mime,name));
  const row = {asset_id:Utilities.getUuid(),file_name:name,mime_type:mime,size_bytes:bytes.length,drive_file_id:file.getId(),purpose:'lpj_activity_photo',document_id:documentId,uploaded_by:actor.user_id,uploaded_at:now.toISOString(),expires_at:expires.toISOString(),embedded_document_id:'',cleanup_status:'active',is_active:'TRUE'};
  appendObject_('Assets',row);
  audit_(actor,'upload_activity_photo','Assets',row.asset_id,'Foto kegiatan LPJ dikompresi dan diunggah; retensi 365 hari.');
  return {asset_id:row.asset_id,file_name:name,size_bytes:bytes.length,expires_at:row.expires_at};
}
function getAsset_(req) {
  const actor = authUser_(req.token);
  const row = findById_('Assets','asset_id',String(req.asset_id||''));
  if (!row || row.is_active === 'FALSE' || !row.drive_file_id) throw new Error('Sumber foto tidak tersedia. Buka dokumen final untuk melihat dokumentasinya.');
  if (row.purpose === 'lpj_activity_photo') {
    const doc = findById_('Documents','document_id',row.document_id);
    if (!doc) throw new Error('Dokumen induk foto tidak ditemukan.');
    if (actor.role_id !== 'super_admin' && actor.role_id !== 'secretary') throw new Error('Tidak memiliki izin melihat foto ini.');
    if (new Date(row.expires_at).getTime() <= Date.now()) throw new Error('Masa simpan foto sumber telah berakhir. Buka dokumen final untuk melihat foto.');
  } else if (actor.role_id !== 'super_admin' && row.purpose !== 'brand_asset') {
    throw new Error('Tidak memiliki izin melihat aset ini.');
  }
  const blob = DriveApp.getFileById(row.drive_file_id).getBlob();
  const previewLimit = row.purpose === 'brand_asset' ? APP.maxBrandAssetBytes : APP.maxActivityPhotoBytes + 500000;
  if (blob.getBytes().length > previewLimit) throw new Error('Aset terlalu besar untuk pratinjau.');
  return {file_name:row.file_name,mime_type:row.mime_type,base64:Utilities.base64Encode(blob.getBytes())};
}
function listAssets_(req) {
  const actor = authUser_(req.token);
  return readRows_('Assets').filter(r => r.purpose === 'brand_asset' && r.is_active !== 'FALSE').map(r=>({asset_id:r.asset_id,file_name:r.file_name,mime_type:r.mime_type,size_bytes:r.size_bytes,purpose:r.purpose,uploaded_at:r.uploaded_at}));
}
function managedRoot_(){
  const rootId=PropertiesService.getScriptProperties().getProperty('ROOT_FOLDER_ID');
  if(!rootId)throw new Error('Folder aplikasi belum dikonfigurasi.');
  return DriveApp.getFolderById(rootId);
}
function managedTopFolders_(root){
  const allowed=['00 - Aset dan Logo','01 - Template','02 - Dokumen Aktif','03 - Arsip Dokumen','04 - Hasil Ekspor','05 - Backup','LPJ - Foto Kegiatan Sementara'];
  const folders=[];allowed.forEach(name=>{const found=root.getFoldersByName(name);if(found.hasNext())folders.push(found.next());});
  return folders;
}
function collectManagedFiles_(folder,path,depth,out){
  const files=folder.getFiles();
  while(files.hasNext()){
    const file=files.next();out.push(managedFileInfo_(file,path,false));
  }
  if(depth>=100)throw new Error('Folder aplikasi terlalu dalam untuk dipindai dengan aman.');
  const children=folder.getFolders();
  while(children.hasNext()){const child=children.next();collectManagedFiles_(child,path+'/'+child.getName(),depth+1,out);}
}
function managedFileInfo_(file,path,trashed){
  return {file_id:file.getId(),name:file.getName(),mime_type:file.getMimeType(),size_bytes:Number(file.getSize())||0,created_at:file.getDateCreated().toISOString(),updated_at:file.getLastUpdated().toISOString(),url:file.getUrl(),folder_path:path,trashed:trashed};
}
function markDocumentAfterTrash_(entry){
  if(entry.document_id){
    const doc=findById_('Documents','document_id',String(entry.document_id));
    if(doc&&doc.status!=='deleted'){doc.status='deleted';doc.updated_at=new Date().toISOString();upsertByKey_('Documents','document_id',doc);}
  }
  if(entry.asset_id){
    const asset=findById_('Assets','asset_id',String(entry.asset_id));
    if(asset&&asset.is_active!=='FALSE'){asset.is_active='FALSE';upsertByKey_('Assets','asset_id',asset);}
  }
}
function restoreDocumentAfterTrash_(entry,actor){
  if(entry.document_id){
    const doc=findById_('Documents','document_id',String(entry.document_id));
    if(doc&&doc.status==='deleted'){doc.status=String(entry.previous_document_status||'draft');doc.updated_at=new Date().toISOString();upsertByKey_('Documents','document_id',doc);}
  }
  if(entry.asset_id&&entry.previous_asset_active!=='FALSE'){const asset=findById_('Assets','asset_id',String(entry.asset_id));if(asset){asset.is_active='TRUE';upsertByKey_('Assets','asset_id',asset);}}
}
function listManagedFiles_(req){
  const actor=authUser_(req.token);requireSuperAdmin_(actor);
  const root=managedRoot_();const showTrash=req.trash===true||String(req.trash)==='true';
  const query=String(req.q||'').toLowerCase().trim();const folderFilter=String(req.folder||'');
  const items=[];
  if(showTrash){
    readRows_('Managed_File_Trash').filter(row=>row.status==='trashed'||row.status==='pending').forEach(function(row){
      const file=DriveApp.getFileById(String(row.file_id));
      if(!file.isTrashed()){
        if(row.status==='pending'){row.status='failed';upsertByKey_('Managed_File_Trash','file_id',row);return;}
        row.status='restored';row.restored_at=new Date().toISOString();row.restored_by='drive';
        upsertByKey_('Managed_File_Trash','file_id',row);restoreDocumentAfterTrash_(row,{user_id:'drive'});
        return;
      }
      if(row.status==='pending'){row.status='trashed';upsertByKey_('Managed_File_Trash','file_id',row);}
      markDocumentAfterTrash_(row);
      items.push({file_id:String(row.file_id),name:String(row.file_name),mime_type:file.getMimeType(),size_bytes:Number(file.getSize())||0,created_at:file.getDateCreated().toISOString(),updated_at:file.getLastUpdated().toISOString(),url:file.getUrl(),folder_path:String(row.original_folder_path),trashed:true,document_id:String(row.document_id||'')});
    });
  }else{
    managedTopFolders_(root).forEach(function(folder){
      if(folderFilter&&folder.getName()!==folderFilter)return;
      collectManagedFiles_(folder,folder.getName(),0,items);
    });
  }
  const filtered=items.filter(item=>!query||(item.name+' '+item.folder_path+' '+item.mime_type).toLowerCase().includes(query));
  filtered.sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at)));
  return {items:filtered,total:filtered.length,folders:managedTopFolders_(root).map(f=>f.getName()),trash:showTrash};
}
function managedLocationForFile_(file){
  const root=managedRoot_();const rootId=root.getId();const topFolders=managedTopFolders_(root);
  const topIds=topFolders.map(folder=>folder.getId());
  const parents=file.getParents();
  while(parents.hasNext()){
    const immediateParent=parents.next();let folder=immediateParent;const path=[];
    while(folder){
      path.unshift(folder.getName());
      if(topIds.indexOf(folder.getId())>=0)return {folder_id:immediateParent.getId(),folder_path:path.join('/')};
      if(folder.getId()===rootId)break;
      const ancestors=folder.getParents();folder=ancestors.hasNext()?ancestors.next():null;
    }
  }
  throw new Error('File berada di luar folder aplikasi Ruang Sekretaris OSIM.');
}
function trashManagedFile_(req){
  const actor=authUser_(req.token);requireSuperAdmin_(actor);
  const id=String(req.file_id||'');if(!id)throw new Error('ID file wajib diisi.');
  const file=DriveApp.getFileById(id);if(file.isTrashed())throw new Error('File sudah berada di Sampah.');
  const location=managedLocationForFile_(file);const now=new Date().toISOString();
  const linked=readRows_('Documents').find(doc=>[doc.content_file_id,doc.google_doc_id,doc.archive_doc_id,doc.workspace_file_id].some(value=>String(value||'')===id));
  const previousStatus=linked?String(linked.status||'draft'):'';
  const linkedAsset=readRows_('Assets').find(asset=>String(asset.drive_file_id||'')===id);
  const row={file_id:id,file_name:file.getName(),original_folder_id:location.folder_id,original_folder_path:location.folder_path,trashed_at:now,trashed_by:actor.user_id,document_id:linked?linked.document_id:'',previous_document_status:previousStatus,asset_id:linkedAsset?linkedAsset.asset_id:'',previous_asset_active:linkedAsset?String(linkedAsset.is_active||'TRUE'):'',status:'pending',restored_at:'',restored_by:''};
  upsertByKey_('Managed_File_Trash','file_id',row);
  try{file.setTrashed(true);}catch(err){row.status='failed';upsertByKey_('Managed_File_Trash','file_id',row);throw err;}
  row.status='trashed';upsertByKey_('Managed_File_Trash','file_id',row);
  markDocumentAfterTrash_(row);
  audit_(actor,'trash','Managed_File_Trash',id,'File dipindahkan ke Sampah Drive dari '+location.folder_path+'.');
  return {file_id:id,trashed:true,folder_path:location.folder_path,document_id:row.document_id};
}
function restoreManagedFile_(req){
  const actor=authUser_(req.token);requireSuperAdmin_(actor);
  const id=String(req.file_id||'');const row=findById_('Managed_File_Trash','file_id',id);
  if(!row||row.status!=='trashed')throw new Error('Catatan file di Sampah tidak ditemukan.');
  const file=DriveApp.getFileById(id);if(!file.isTrashed())throw new Error('File sudah dipulihkan dari Sampah Drive.');
  file.setTrashed(false);file.moveTo(DriveApp.getFolderById(String(row.original_folder_id)));
  row.status='restored';row.restored_at=new Date().toISOString();row.restored_by=actor.user_id;upsertByKey_('Managed_File_Trash','file_id',row);
  restoreDocumentAfterTrash_(row,actor);
  audit_(actor,'restore','Managed_File_Trash',id,'File dipulihkan ke '+row.original_folder_path+'.');
  return {file_id:id,restored:true,folder_path:row.original_folder_path,document_id:row.document_id};
}
function uploadBrandAsset_(req) {
  const actor=authUser_(req.token);requireSuperAdmin_(actor);
  const name=safeFileName_(req.file_name||'aset');const mime=String(req.mime_type||'');
  if(!/^image\/(png|jpeg)$/.test(mime))throw new Error('Agar kompatibel dengan dokumen Google, aset identitas harus PNG atau JPEG.');
  const encoded=String(req.base64||'');if(!encoded||encoded.length*.75>APP.maxBrandAssetBytes)throw new Error('Ukuran aset maksimal 4 MB.');
  const placement=String(req.placement||'');
  const placements={brand_logo:['sidebar_logo_asset_id','cover_logo_asset_id'],sidebar_logo:['sidebar_logo_asset_id'],cover_logo:['cover_logo_asset_id'],login_visual:['login_visual_asset_id'],dashboard_hero:['dashboard_hero_asset_id'],page404:['page404_asset_id'],workspace_logo:['workspace_logo_asset_id']};
  if(placement&&!placements[placement])throw new Error('Lokasi gambar tampilan tidak dikenal.');
  const bytes=Utilities.base64Decode(encoded);const file=folderByName_('00 - Aset dan Logo').createFile(Utilities.newBlob(bytes,mime,name));
  const row={asset_id:Utilities.getUuid(),file_name:name,mime_type:mime,size_bytes:bytes.length,drive_file_id:file.getId(),purpose:'brand_asset',document_id:'',uploaded_by:actor.user_id,uploaded_at:new Date().toISOString(),expires_at:'',embedded_document_id:'',cleanup_status:'not_applicable',is_active:'TRUE'};
  appendObject_('Assets',row);
  (placements[placement]||[]).forEach(key=>upsertSetting_(key,row.asset_id,'asset_id','Aset gambar tampilan '+placement+'.',actor.user_id));
  audit_(actor,'upload_brand_asset','Assets',row.asset_id,'Aset identitas diunggah'+(placement?' untuk '+placement:' tanpa pemasangan otomatis')+'.');return {asset_id:row.asset_id,file_name:name,placement:placement};
}

function exportGoogleDocAction_(req) {
  const actor=authUser_(req.token);const docRow=findById_('Documents','document_id',String(req.document_id||''));if(!docRow||docRow.status==='deleted')throw new Error('Dokumen tidak ditemukan atau sudah dipindahkan ke Sampah.');
  const native=createWorkspaceFile_(docRow,actor,false);
  return {url:native.url,workspace_file_id:native.id,workspace_type:native.type};
}
function exportFile_(req) {
  const actor=authUser_(req.token);const format=String(req.format||'').toLowerCase();
  if(!['pdf','docx','xlsx','pptx'].includes(format))throw new Error('Format ekspor belum didukung.');
  const docRow=findById_('Documents','document_id',String(req.document_id||''));
  if(!docRow||docRow.status==='deleted')throw new Error('Dokumen tidak ditemukan atau sudah dipindahkan ke Sampah.');
  const native=createWorkspaceFile_(docRow,actor,false);const source=DriveApp.getFileById(native.id);let blob;
  const mimeByFormat={
    pdf:MimeType.PDF,
    docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  };
  if(format==='pdf')blob=source.getAs(MimeType.PDF);
  else {
    const expected=docRow.doc_type==='sheet'?'xlsx':docRow.doc_type==='slides'?'pptx':'docx';
    if(format!==expected)throw new Error('Format file tidak sesuai dengan jenis template. Format yang sesuai: '+expected.toUpperCase()+'.');
    const endpoint='https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(native.id)+'/export?mimeType='+encodeURIComponent(mimeByFormat[format]);
    const response=UrlFetchApp.fetch(endpoint,{method:'get',headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},muteHttpExceptions:true});
    if(response.getResponseCode()!==200)throw new Error('Ekspor '+format.toUpperCase()+' gagal. Periksa izin Google Drive dan layanan ekspor.');
    blob=response.getBlob();
  }
  const fileName=safeFileName_(docRow.title)+'.'+format;blob.setName(fileName);
  const file=upsertExportFile_(docRow,format,blob,actor,fileName);
  const exportId=Utilities.getUuid();
  appendObject_('Export_Log',{export_id:exportId,document_id:docRow.document_id,format:format,drive_file_id:file.getId(),file_name:file.getName(),created_at:new Date().toISOString(),created_by:actor.user_id,status:'success'});
  audit_(actor,'export','Export_Log',exportId,'Dokumen diekspor ke '+format.toUpperCase()+'; file Drive diperbarui bila sudah tersedia.');
  const result={url:file.getUrl(),download_url:'https://drive.google.com/uc?export=download&id='+encodeURIComponent(file.getId()),file_id:file.getId(),file_name:file.getName(),format:format,mime_type:blob.getContentType(),size_bytes:blob.getBytes().length};
  const includeDownload=req.include_download!==false&&String(req.include_download).toLowerCase()!=='false';
  // Keep the JSON response bounded. Very large exports remain safely stored in Drive.
  if(includeDownload&&result.size_bytes<=18*1024*1024)result.base64=Utilities.base64Encode(blob.getBytes());
  else if(includeDownload)result.direct_download=false;
  return result;
}

function upsertExportFile_(docRow,format,blob,filename){
  const folder=folderByName_('04 - Hasil Ekspor');
  const marker='RuangSekretarisOSIM|'+String(docRow.document_id)+'|'+format;
  const logs=readRows_('Export_Log').filter(r=>String(r.document_id)===String(docRow.document_id)&&String(r.format)===format&&r.drive_file_id);
  logs.sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
  let file=null;
  // First choice: the exact file ID previously recorded for this document+format.
  for(const row of logs){
    try{const candidate=DriveApp.getFileById(String(row.drive_file_id));if(!candidate.isTrashed()){file=candidate;break;}}catch(_){}
  }
  // Recovery path for an export made before Export_Log was populated with its file ID.
  if(!file){
    const files=folder.getFiles();
    while(files.hasNext()){
      const candidate=files.next();
      if(!candidate.isTrashed()&&String(candidate.getDescription()||'')===marker){file=candidate;break;}
    }
  }
  if(file){
    const endpoint='https://www.googleapis.com/upload/drive/v3/files/'+encodeURIComponent(file.getId())+'?uploadType=media';
    const response=UrlFetchApp.fetch(endpoint,{method:'patch',contentType:blob.getContentType()||'application/octet-stream',payload:blob.getBytes(),headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},muteHttpExceptions:true});
    if(response.getResponseCode()<200||response.getResponseCode()>=300)throw new Error('File ekspor lama ditemukan, tetapi gagal diperbarui di Drive ('+response.getResponseCode()+').');
    file.setName(filename);file.setDescription(marker);file.moveTo(folder);
  }else{
    file=folder.createFile(blob).setName(filename);file.setDescription(marker);
  }
  return file;
}
function createWorkspaceFile_(docRow,actor,isRetentionSnapshot){
  const type=String(docRow.doc_type||'proposal');
  if(type==='sheet')return buildGoogleSheet_(docRow,actor);
  if(type==='slides')return buildGoogleSlides_(docRow,actor);
  const url=buildGoogleDoc_(docRow,actor,isRetentionSnapshot);const row=findById_('Documents','document_id',docRow.document_id);
  return {url:url,id:row.google_doc_id,type:'docs'};
}
function buildGoogleSheet_(docRow,actor){
  const data=readJsonFile_(docRow.content_file_id);const ss=docRow.workspace_file_id?SpreadsheetApp.openById(docRow.workspace_file_id):SpreadsheetApp.create(docRow.title||'Dokumen OSIM');const sections=data.sections||[];
  const first=ss.getSheets()[0];first.clear();let usedFirst=false;
  ss.getSheets().slice(1).forEach(sh=>ss.deleteSheet(sh));
  sections.forEach(function(section,index){
    const name=safeSheetName_(section.title||('Bagian '+(index+1)));let sh;
    if(!usedFirst){sh=first;sh.setName(name);usedFirst=true;}else sh=ss.insertSheet(uniqueSheetName_(ss,name));
    sh.getRange('A1').setValue(section.title||'');sh.getRange('A1').setFontWeight('bold').setFontSize(14).setFontColor('#2F766D');
    if(section.content){sh.getRange(3,1,Math.max(1,String(section.content).split(/\r?\n/).length),1).setValues(String(section.content).split(/\r?\n/).map(line=>[line]));}
    if(section.table&&section.table.length){const start=String(section.content||'').split(/\r?\n/).length+5;sh.getRange(start,1,section.table.length,Math.max.apply(null,section.table.map(r=>r.length))).setValues(section.table.map(r=>r.map(v=>String(v==null?'':v))));sh.getRange(start,1,1,Math.max.apply(null,section.table.map(r=>r.length))).setBackground('#DFF1EB').setFontWeight('bold');}
    const structured=sectionExportRows_(section);
    if(structured.length){const start=sh.getLastRow()+2;sh.getRange(start,1,structured.length,Math.max.apply(null,structured.map(r=>r.length))).setValues(structured);sh.getRange(start,1,1,Math.max.apply(null,structured.map(r=>r.length))).setBackground('#DFF1EB').setFontWeight('bold');}
    sectionFields_(section).forEach(function(field){
      if(['repeater','budget_repeater','budget-repeater'].indexOf(field.input_type)>=0)return;
      const line=String(field.label||field.key||'Isian')+': '+fieldValueText_(field.value,field);
      sh.appendRow([line]);
    });
    sh.getDataRange().setWrap(true);sh.autoResizeColumns(1,Math.max(1,sh.getLastColumn()));
  });
  if(!usedFirst)first.getRange('A1').setValue(docRow.title);
  const file=DriveApp.getFileById(ss.getId());file.moveTo(folderByName_('04 - Hasil Ekspor'));
  docRow.workspace_file_id=ss.getId();docRow.workspace_file_url=ss.getUrl();docRow.updated_at=new Date().toISOString();upsertByKey_('Documents','document_id',docRow);
  audit_(actor,'export_google_sheet','Documents',docRow.document_id,'Spreadsheet Google dibuat.');return {url:ss.getUrl(),id:ss.getId(),type:'sheets'};
}
function buildGoogleSlides_(docRow,actor){
  const data=readJsonFile_(docRow.content_file_id);const pres=docRow.workspace_file_id?SlidesApp.openById(docRow.workspace_file_id):SlidesApp.create(docRow.title||'Dokumen OSIM');const slides=pres.getSlides();const first=slides[0];
  slides.slice(1).forEach(slide=>slide.remove());first.getPageElements().forEach(el=>{try{el.remove();}catch(_){}});
  first.insertTextBox(docRow.title||'Dokumen OSIM',55,95,610,90).getText().getTextStyle().setFontSize(28).setBold(true).setForegroundColor('#2F766D');
  first.insertTextBox('ORGANISASI SISWA INTRA MADRASAH (OSIM)\nMAN 1 MESUJI\n'+String(docRow.academic_year||''),55,210,610,90).getText().getTextStyle().setFontSize(16).setForegroundColor('#466F9F');
  (data.sections||[]).filter(s=>s.key!=='cover'&&s.kind!=='cover').forEach(function(section){
    const slide=pres.appendSlide(SlidesApp.PredefinedLayout.BLANK);slide.insertTextBox(String(section.title||''),38,28,650,48).getText().getTextStyle().setFontSize(22).setBold(true).setForegroundColor('#2F766D');
    let body=String(section.content||'');if(section.table&&section.table.length)body+='\n\n'+section.table.map(r=>r.join(' | ')).join('\n');
    sectionFields_(section).forEach(function(field){if(['repeater','budget_repeater','budget-repeater'].indexOf(field.input_type)>=0)return;body+='\n\n'+String(field.label||field.key||'Isian')+':\n'+fieldValueText_(field.value,field);});
    const structured=sectionExportRows_(section);if(structured.length)body+='\n\n'+structured.map(r=>r.join(' | ')).join('\n');
    slide.insertTextBox(body,45,100,630,275).getText().getTextStyle().setFontSize(13).setForegroundColor('#18333C');
    (section.images||[]).forEach(img=>{if(img.asset_id){const a=findById_('Assets','asset_id',img.asset_id);if(a&&a.drive_file_id)slide.insertImage(DriveApp.getFileById(a.drive_file_id).getBlob()).setWidth(220);}});
  });
  const file=DriveApp.getFileById(pres.getId());file.moveTo(folderByName_('04 - Hasil Ekspor'));
  docRow.workspace_file_id=pres.getId();docRow.workspace_file_url=pres.getUrl();docRow.updated_at=new Date().toISOString();upsertByKey_('Documents','document_id',docRow);
  audit_(actor,'export_google_slides','Documents',docRow.document_id,'Google Slides dibuat.');return {url:pres.getUrl(),id:pres.getId(),type:'slides'};
}
function safeSheetName_(name){return String(name||'Bagian').replace(/[\\/?*\[\]:]/g,' ').slice(0,90)||'Bagian';}
function uniqueSheetName_(ss,name){let out=name,n=2;while(ss.getSheetByName(out)){out=(name.slice(0,85)+' '+n++).slice(0,99);}return out;}
function buildGoogleDoc_(docRow, actor, isRetentionSnapshot) {
  const data=readJsonFile_(docRow.content_file_id);
  if(!isRetentionSnapshot&&docRow.doc_type==='proposal'&&data.template_id==='proposal-class-meeting-osim-v2'){
    return buildGoogleDocFromProposalTemplate_(docRow,actor,data);
  }
  const existingId=docRow.google_doc_id;
  const doc=(!isRetentionSnapshot && existingId)?DocumentApp.openById(existingId):DocumentApp.create((isRetentionSnapshot?'Arsip Dokumentasi - ':'')+(docRow.title||'Dokumen OSIM'));
  const body=doc.getBody();body.clear();body.setMarginTop(50).setMarginBottom(50).setMarginLeft(58).setMarginRight(58);
  const sections=data.sections||[];const assetsToMark=[];
  const hasMissingSourceImages=sections.some(function(s){return (s.images||[]).some(function(im){if(!im.asset_id)return false;const a=findById_('Assets','asset_id',String(im.asset_id));return !a||!a.drive_file_id;});});
  if(!isRetentionSnapshot && existingId && hasMissingSourceImages){return DocumentApp.openById(existingId).getUrl();}
  sections.forEach(function(section,index){
    const isCover=section.key==='cover'||section.kind==='cover';
    if(index>0)body.appendPageBreak();
    if(isCover){
      const coverFields=sectionFields_(section);
      const logoField=coverFields.find(f=>f.key==='cover_logo_asset_id'||f.key==='logo');
      const coverLines=coverFields.length?coverFields.filter(f=>f.input_type!=='asset'&&f.value!==''&&f.value!=null).map(f=>fieldValueText_(f.value,f)):String(section.content||docRow.title).split(/\r?\n/);
      coverLines.forEach(function(line,i){const p=body.appendParagraph(line||'');p.setAlignment(DocumentApp.HorizontalAlignment.CENTER);p.setSpacingAfter(8);if(i<3){p.setBold(true);p.setFontSize(i===0?16:13);}else p.setFontSize(11);});
      body.appendParagraph('');
      const logoId=logoField&&logoField.value?String(logoField.value):getBranding_().cover_logo_asset_id;const logo=logoId?findById_('Assets','asset_id',logoId):null;
      if(logo&&logo.drive_file_id){const logoParagraph=body.appendParagraph('');logoParagraph.setAlignment(DocumentApp.HorizontalAlignment.CENTER);logoParagraph.appendInlineImage(DriveApp.getFileById(logo.drive_file_id).getBlob()).setWidth(145);}
      else body.appendParagraph('LOGO OSIM / MAN 1 MESUJI').setAlignment(DocumentApp.HorizontalAlignment.CENTER).setForegroundColor('#557B6F');
      return;
    }
    const heading=body.appendParagraph(String(section.title||'Bagian Dokumen'));heading.setHeading(DocumentApp.ParagraphHeading.HEADING2);heading.setBold(true).setForegroundColor('#245D52');
    String(section.content||'').split(/\r?\n/).forEach(function(line){const p=body.appendParagraph(line);p.setFontSize(10).setLineSpacing(1.3).setSpacingAfter(5);});
    if(section.table&&section.table.length){const table=body.appendTable(section.table.map(row=>row.map(v=>String(v==null?'':v))));table.setBorderWidth(0.6);}
    sectionFields_(section).forEach(function(field){
      if(['repeater','budget_repeater','budget-repeater'].indexOf(field.input_type)>=0)return;
      const value=fieldValueText_(field.value,field);if(!value)return;
      const p=body.appendParagraph(String(field.label||field.key||'Isian')+': '+value);p.setFontSize(10).setLineSpacing(1.3).setSpacingAfter(5);
    });
    const structured=sectionExportRows_(section);
    if(structured.length){const table=body.appendTable(structured.map(row=>row.map(v=>String(v==null?'':v))));table.setBorderWidth(0.6);}
    (section.images||[]).forEach(function(image){
      if(!image.asset_id)return;
      const asset=findById_('Assets','asset_id',String(image.asset_id));if(!asset||!asset.drive_file_id)return;
      const img=body.appendImage(DriveApp.getFileById(asset.drive_file_id).getBlob());img.setWidth(Math.min(420,img.getWidth()));
      body.appendParagraph(String(image.caption||image.file_name||'Dokumentasi kegiatan')).setItalic(true).setFontSize(8).setAlignment(DocumentApp.HorizontalAlignment.CENTER);
      assetsToMark.push(asset.asset_id);
    });
  });
  if(isRetentionSnapshot){body.insertParagraph(0,'SALINAN ARSIP OTOMATIS — BUKAN DOKUMEN PENGESAHAN').setBold(true).setForegroundColor('#A45B32').setAlignment(DocumentApp.HorizontalAlignment.CENTER);}
  doc.saveAndClose();
  const file=DriveApp.getFileById(doc.getId());file.moveTo(folderByName_('04 - Hasil Ekspor'));
  if(!isRetentionSnapshot){docRow.google_doc_id=doc.getId();docRow.workspace_file_id=doc.getId();docRow.workspace_file_url=doc.getUrl();docRow.updated_at=new Date().toISOString();upsertByKey_('Documents','document_id',docRow);}
  else {docRow.archive_doc_id=doc.getId();upsertByKey_('Documents','document_id',docRow);}
  assetsToMark.forEach(id=>{const a=findById_('Assets','asset_id',id);if(a){a.embedded_document_id=doc.getId();a.cleanup_status='embedded';upsertByKey_('Assets','asset_id',a);}});
  if(!isRetentionSnapshot)audit_(actor,'export_google_doc','Documents',docRow.document_id,'Salinan Google Docs dibuat/diperbarui.');
  return doc.getUrl();
}

function buildGoogleDocFromProposalTemplate_(docRow,actor,data){
  const values=proposalTemplateValues_(data,docRow);
  const templateId=proposalTemplateDocumentId_();
  const revision=String(docRow.updated_at||'');
  const marker='RuangSekretarisOSIM|proposal-template-v1|'+revision;
  const existingId=String(docRow.google_doc_id||docRow.workspace_file_id||'');
  if(existingId){
    try{
      const existing=DriveApp.getFileById(existingId);
      if(!existing.isTrashed()&&String(existing.getDescription()||'')===marker)return existing.getUrl();
    }catch(error){console.warn('Dokumen ekspor sebelumnya tidak dapat digunakan; membuat salinan baru.',error);}
  }
  const outputFolder=folderByName_('04 - Hasil Ekspor');
  const file=DriveApp.getFileById(templateId).makeCopy(safeFileName_(docRow.title||'Proposal OSIM'),outputFolder);
  let doc;
  try{
    doc=DocumentApp.openById(file.getId());
    Object.keys(values).forEach(function(key){replaceProposalTemplateTag_(doc,key,values[key]);});
    replaceProposalCoverLogo_(doc);
    const unresolved=doc.getBody().findText('\\{\\{[^{}]+\\}\\}');
    if(unresolved)throw new Error('Ekspor dihentikan karena ada penanda template yang belum terisi. Periksa paket template proposal.');
    doc.saveAndClose();
  }catch(error){
    try{file.setTrashed(true);}catch(cleanupError){console.error('Gagal membersihkan salinan template yang tidak lengkap.',cleanupError);}
    throw error;
  }
  file.setDescription(marker);
  if(existingId&&existingId!==file.getId()){
    try{
      const previous=DriveApp.getFileById(existingId);
      if(!previous.isTrashed())previous.moveTo(folderByName_('05 - Backup'));
    }catch(error){console.warn('Dokumen ekspor lama tidak dapat dipindahkan ke folder backup.',error);}
  }
  docRow.google_doc_id=file.getId();docRow.workspace_file_id=file.getId();docRow.workspace_file_url=doc.getUrl();docRow.updated_at=revision;
  upsertByKey_('Documents','document_id',docRow);
  audit_(actor,'export_google_doc','Documents',docRow.document_id,'Salinan Google Docs dari template DOCX proposal dibuat/diperbarui.');
  return doc.getUrl();
}

function proposalTemplateDocumentId_(){
  const properties=PropertiesService.getScriptProperties();
  const savedId=String(properties.getProperty(APP.proposalTemplateProperty)||'');
  if(savedId){
    try{
      const saved=Drive.Files.get(savedId,{fields:'id,mimeType'});
      if(saved.mimeType==='application/vnd.google-apps.document')return savedId;
      throw new Error('Template proposal tersimpan bukan Google Docs.');
    }catch(error){
      throw new Error('Template Google Docs proposal tidak dapat dibuka. Hapus Script Property '+APP.proposalTemplateProperty+' lalu ekspor ulang untuk membuat ulang template. Detail: '+error.message);
    }
  }
  const response=UrlFetchApp.fetch(APP.proposalTemplateUrl,{method:'get',headers:{Accept:'application/vnd.github.raw','X-GitHub-Api-Version':'2022-11-28'},muteHttpExceptions:true});
  if(response.getResponseCode()!==200)throw new Error('Template DOCX proposal tidak dapat diunduh dari repository ('+response.getResponseCode()+'). Pastikan file template sudah dipublikasikan pada branch utama.');
  const blob=response.getBlob().setName('Proposal-OSIM-Template.docx');
  const imported=Drive.Files.create(
    {name:'Template Induk Proposal OSIM',mimeType:'application/vnd.google-apps.document'},
    blob,
    {fields:'id,mimeType'}
  );
  if(!imported||!imported.id||imported.mimeType!=='application/vnd.google-apps.document')throw new Error('Google Drive tidak berhasil mengonversi template DOCX menjadi Google Docs.');
  DriveApp.getFileById(imported.id).moveTo(folderByName_('00 - Template Dokumen'));
  properties.setProperty(APP.proposalTemplateProperty,imported.id);
  return imported.id;
}

function proposalTemplateValues_(data,docRow){
  const values={};
  const sections=Object.create(null);(data.sections||[]).forEach(function(section){sections[String(section.key||'')]=section;});
  const field=function(sectionKey,fieldKey,fallback){
    const section=sections[sectionKey];const item=sectionFields_(section).find(function(entry){return String(entry.key)===fieldKey;});
    return item&&item.value!==undefined?item.value:fallback;
  };
  const text=function(value){return value===null||value===undefined?'':String(value).replace(/\r\n?/g,'\n').trim();};
  const lines=function(value){const result=text(value).split('\n');while(result.length&&result[result.length-1]==='')result.pop();return result;};
  const paragraphs=function(value,limit,label){
    const result=text(value).split(/\n\s*\n/).map(function(part){return part.replace(/\n/g,' ').trim();}).filter(Boolean);
    if(result.length>limit)throw new Error(label+' melebihi kapasitas layout template ('+limit+' paragraf). Kurangi jumlah paragraf sebelum ekspor.');
    return result;
  };
  const putLines=function(prefix,value,count,label){
    const parts=lines(value);
    if(parts.length>count)throw new Error(label+' melebihi kapasitas template ('+count+' baris).');
    for(let i=0;i<count;i++)values[prefix+'_'+(i+1)]=parts[i]||'';
  };
  const letterhead=lines(field('letterhead','letterhead',''));
  if(letterhead.length>4)throw new Error('Kop surat maksimal 4 baris agar tetap sesuai template.');
  for(let i=0;i<4;i++)values['letterhead_'+(i+1)]=letterhead[i]||'';
  values.document_title=text(docRow.title||data.title);
  values.academic_year=text(docRow.academic_year||data.academic_year);
  values.proposal_number=text(field('letterhead','proposal_number',''));
  putLines('opening_greeting',field('letterhead','opening_greeting',''),2,'Salam pembuka');
  const openingParagraphs=paragraphs(field('letterhead','opening_text',''),2,'Pembukaan');
  for(let i=0;i<2;i++)values['opening_text_'+(i+1)]=openingParagraphs[i]||'';
  const backgroundParagraphs=paragraphs(field('introduction','background',''),2,'Pendahuluan');
  for(let i=0;i<2;i++)values['background_'+(i+1)]=backgroundParagraphs[i]||'';
  const goals=field('goals-theme','goals',[]);
  if(!Array.isArray(goals)||goals.length>7)throw new Error('Template contoh mendukung maksimal 7 tujuan. Kurangi tujuan sebelum ekspor.');
  for(let i=0;i<7;i++){
    const goal=goals[i]||{};
    values['goal_'+(i+1)+'_title']=text(goal.title);
    values['goal_'+(i+1)+'_description']=text(goal.description);
  }
  values.theme=text(field('goals-theme','theme',''));
  const schedule=lines(field('implementation','event_schedule',''));
  if(schedule.length>3)throw new Error('Jadwal kegiatan maksimal 3 baris agar sesuai template.');
  ['schedule_date','schedule_opening','schedule_competition'].forEach(function(key,index){
    values[key]=text(schedule[index]||'').replace(/^[^:]{1,40}:\s*/,'');
  });
  const competitions=field('implementation','competitions',[]);
  if(!Array.isArray(competitions)||competitions.length>4)throw new Error('Template contoh mendukung maksimal 4 jenis lomba. Kurangi baris lomba sebelum ekspor.');
  for(let i=0;i<4;i++){
    const row=competitions[i]||{};const n=i+1;
    values['competition_'+n+'_number']=String(n);
    values['competition_'+n+'_name']=text(row.competition);
    values['competition_'+n+'_time']=text(row.time);
    values['competition_'+n+'_place']=text(row.place);
    values['competition_'+n+'_participants']=text(row.participants);
  }
  const committee=field('committee','committee_rows',[]);
  const committeeCapacities=[1,1,2,3,3,2,2,3,1,16];
  if(!Array.isArray(committee)||committee.length>committeeCapacities.length)throw new Error('Template contoh mendukung maksimal 10 baris kepanitiaan.');
  committeeCapacities.forEach(function(capacity,index){
    const row=committee[index]||{};const names=text(row.names).split(/[;\n]+/).map(function(name){return name.trim();}).filter(Boolean);
    if(names.length>capacity)throw new Error('Baris panitia '+(index+1)+' memiliki terlalu banyak nama untuk tata letak template.');
    for(let i=0;i<capacity;i++)values['committee_'+(index+1)+'_name_'+(i+1)]=names[i]||'';
    values['committee_'+(index+1)+'_task']=text(row.task||row.responsible);
  });
  const budgetRows=field('budget','budget_rows',[]);
  const budgetCapacities=[3,3,4,3,2,2,1];
  const budgetGroups=[];const groupIndex=Object.create(null);
  (Array.isArray(budgetRows)?budgetRows:[]).forEach(function(row){
    const group=text(row&&row.group);const item=text(row&&row.item);const amount=row&&row.amount;
    if(!group&&!item&&(amount===undefined||amount===''))return;
    if(!group)throw new Error('Setiap baris RAB harus memiliki nama kelompok anggaran.');
    if(!Object.prototype.hasOwnProperty.call(groupIndex,group)){groupIndex[group]=budgetGroups.length;budgetGroups.push({name:group,items:[],subtotal:0});}
    const target=budgetGroups[groupIndex[group]];const numeric=Number(amount);
    if(amount!==''&&amount!==null&&amount!==undefined&&!isFinite(numeric))throw new Error('Nominal RAB harus berupa angka.');
    target.items.push({item:item,amount:amount===''||amount===null||amount===undefined?'':numeric});
    target.subtotal+=amount===''||amount===null||amount===undefined?0:numeric;
  });
  if(budgetGroups.length>budgetCapacities.length)throw new Error('Template contoh mendukung maksimal 7 kelompok RAB.');
  budgetCapacities.forEach(function(capacity,index){
    const group=budgetGroups[index]||{};const items=group.items||[];
    if(items.length>capacity)throw new Error('Kelompok RAB "'+group.name+'" melebihi kapasitas '+capacity+' baris pada template.');
    values['budget_'+(index+1)+'_group']=group.name||'';
    for(let i=0;i<capacity;i++){
      const item=items[i]||{};values['budget_'+(index+1)+'_item_'+(i+1)]=item.item||'';
      values['budget_'+(index+1)+'_amount_'+(i+1)]=item.amount===''?'':formatRupiah_(item.amount);
    }
    values['budget_'+(index+1)+'_subtotal']=items.length?formatRupiah_(group.subtotal):'';
  });
  values.budget_total=budgetGroups.length?formatRupiah_(budgetGroups.reduce(function(sum,group){return sum+group.subtotal;},0)):'';
  const closingParagraphs=paragraphs(field('closing','closing_text',''),3,'Penutup');
  for(let i=0;i<3;i++)values['closing_text_'+(i+1)]=closingParagraphs[i]||'';
  values.closing_greeting=text(field('closing','closing_greeting',''));
  values.prepared_by=text(field('approval','prepared_by',''));
  values.chairperson=text(field('approval','chairperson',''));
  ['advisor','student_affairs','principal'].forEach(function(key){
    const parts=lines(field('approval',key,''));
    values[key+'_name']=parts[0]||'';values[key+'_nip']=parts.slice(1).join(' ').trim();
  });
  return values;
}

function replaceProposalTemplateTag_(doc,key,value){
  const pattern='\\{\\{'+String(key).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\}\\}';
  const containers=[doc.getBody(),doc.getHeader(),doc.getFooter()].filter(Boolean);
  containers.forEach(function(container){
    let match=container.findText(pattern);
    while(match){
      const element=match.getElement().asText();const start=match.getStartOffset();const end=match.getEndOffsetInclusive();
      element.deleteText(start,end);
      const replacement=String(value===null||value===undefined?'':value);
      if(replacement)element.insertText(start,replacement);
      match=container.findText(pattern,match);
    }
  });
}

function replaceProposalCoverLogo_(doc){
  const branding=getBranding_();const logoId=String(branding.cover_logo_asset_id||'');
  if(!logoId)return;
  const asset=findById_('Assets','asset_id',logoId);
  if(!asset||asset.purpose!=='brand_asset'||asset.is_active==='FALSE'||!asset.drive_file_id)throw new Error('Logo sampul yang dipilih tidak tersedia di pustaka aset.');
  const image=findProposalCoverImage_(doc.getBody());
  if(!image)throw new Error('Penanda logo sampul tidak ditemukan pada template proposal.');
  const blob=DriveApp.getFileById(asset.drive_file_id).getBlob();
  if(!/^image\/(png|jpeg)$/.test(String(blob.getContentType()||'')))throw new Error('Logo sampul harus berupa PNG atau JPEG agar dapat ditanam di Google Docs.');
  const parent=image.getParent();
  if(parent.getType()!==DocumentApp.ElementType.PARAGRAPH)throw new Error('Logo sampul berada pada posisi yang tidak didukung template.');
  const index=parent.getChildIndex(image);const width=image.getWidth();const description=image.getAltDescription();
  image.remove();
  const replacement=parent.asParagraph().insertInlineImage(index,blob);
  replacement.setWidth(width);replacement.setAltDescription(description||'Logo OSIM');
}

function findProposalCoverImage_(container){
  const state={first:null,marked:null};
  function visit(element){
    if(!element||typeof element.getNumChildren!=='function')return;
    for(let i=0;i<element.getNumChildren();i++){
      const child=element.getChild(i);
      if(child.getType&&child.getType()===DocumentApp.ElementType.INLINE_IMAGE){
        const image=child.asInlineImage();
        if(!state.first)state.first=image;
        if(image.getAltDescription()==='RUANG_COVER_LOGO')state.marked=image;
      }else visit(child);
    }
  }
  visit(container);
  return state.marked||state.first;
}

function sectionFields_(section){return Array.isArray(section&&section.fields)?section.fields:[];}
function fieldValueText_(value,field){
  if(value===null||value===undefined)return '';
  if(Array.isArray(value))return value.map(function(row){return typeof row==='object'?Object.keys(row).filter(k=>k!=='id').map(k=>String(row[k]||'')).filter(Boolean).join(' — '):String(row);}).join('\n');
  if(typeof value==='object')return Object.keys(value).map(k=>String(value[k]||'')).filter(Boolean).join(' — ');
  return String(value);
}
function sectionExportRows_(section){
  const fields=sectionFields_(section);const repeating=fields.filter(f=>['repeater','budget_repeater','budget-repeater'].indexOf(f.input_type)>=0);
  if(!repeating.length)return [];
  const output=[];
  repeating.forEach(function(field,index){
    const rows=Array.isArray(field.value)?field.value:[];
    let table;
    if(field.input_type==='budget_repeater'||field.input_type==='budget-repeater'){
      const groups=[];const groupIndex={};
      rows.forEach(function(row){
        const group=String(row.group||'');
        if(!Object.prototype.hasOwnProperty.call(groupIndex,group)){groupIndex[group]=groups.length;groups.push({group:group,items:[],subtotal:0});}
        const amount=Number(row.amount)||0;groups[groupIndex[group]].items.push({item:String(row.item||''),amount:amount});groups[groupIndex[group]].subtotal+=amount;
      });
      table=[['No','Jenis','Jenis Anggaran','Anggaran (Rp)','Sub Total (Rp)']];
      groups.forEach(function(group,i){group.items.forEach(function(item,j){table.push([j===0?String(i+1):'',j===0?group.group:'',item.item,formatRupiah_(item.amount),j===group.items.length-1?formatRupiah_(group.subtotal):'']);});});
      table.push(['','','TOTAL','',formatRupiah_(groups.reduce((sum,group)=>sum+group.subtotal,0))]);
    }else{
      const config=field.config||{};const columns=Array.isArray(config.item_fields)?config.item_fields:(Array.isArray(config.columns)?config.columns:(Array.isArray(field.item_fields)?field.item_fields:(Array.isArray(field.columns)?field.columns:[])));
      const keys=columns.length?columns.map(c=>typeof c==='string'?c:c.key):Object.keys(rows[0]||{}).filter(k=>k!=='id');
      const labels=columns.length?columns.map(c=>typeof c==='string'?c:(c.label||c.key)):keys;
      table=keys.length?[labels].concat(rows.map(function(row,i){return keys.map(function(key){return key==='number'?String(i+1):String(row&&row[key]!=null?row[key]:'');});})):[];
    }
    if(!table.length)return;
    if(repeating.length>1)output.push([String(field.label||field.key||('Rincian '+(index+1)))]);
    table.forEach(row=>output.push(row));
  });
  if(!output.length)return [];
  const width=Math.max.apply(null,output.map(row=>row.length));
  return output.map(row=>row.concat(new Array(width-row.length).fill('')));
}
function formatRupiah_(value){return 'Rp '+Number(value||0).toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2});}

function cleanupExpiredActivityPhotos() {
  const cutoff=Date.now();let deleted=0,skipped=0,failed=0;
  const assets=readRows_('Assets').filter(a=>a.purpose==='lpj_activity_photo'&&a.is_active!=='FALSE'&&a.drive_file_id&&a.expires_at&&new Date(a.expires_at).getTime()<=cutoff);
  assets.forEach(function(asset){
    try {
      // Selalu baca ulang: foto lain dalam LPJ yang sama mungkin sudah ikut tertanam oleh snapshot yang baru dibuat.
      let current=findById_('Assets','asset_id',asset.asset_id);
      if(!current||current.is_active==='FALSE'||!current.drive_file_id){skipped++;return;}
      const docRow=findById_('Documents','document_id',current.document_id);
      if(!docRow){current.cleanup_status='orphaned_review';upsertByKey_('Assets','asset_id',current);skipped++;return;}
      // Buat satu salinan arsip yang menyematkan semua foto yang masih tersedia pada dokumen tersebut.
      if(!current.embedded_document_id) {
        buildGoogleDoc_(docRow,{user_id:'system',username:'system'},true);
        current=findById_('Assets','asset_id',asset.asset_id);
      }
      if(!current.embedded_document_id)throw new Error('Foto belum berhasil disematkan ke dokumen arsip; sumber tidak dihapus.');
      // Penghapusan permanen hanya dianggap berhasil jika Drive API mengonfirmasi.
      Drive.Files.delete(current.drive_file_id);
      current.drive_file_id='';current.is_active='FALSE';current.cleanup_status='source_permanently_deleted_after_embedding';current.deleted_at=new Date().toISOString();upsertByKey_('Assets','asset_id',current);
      appendObject_('Activity_Log',{log_id:Utilities.getUuid(),actor_user_id:'system',actor_username:'system',action:'retention_delete',module:'Assets',record_id:current.asset_id,summary:'Sumber foto LPJ dihapus permanen setelah 365 hari; foto tertanam dalam Google Docs arsip.',timestamp:new Date().toISOString()});
      deleted++;
    }catch(err){
      const latest=findById_('Assets','asset_id',asset.asset_id)||asset;latest.cleanup_status='cleanup_failed';upsertByKey_('Assets','asset_id',latest);failed++;console.error('Gagal menghapus foto '+asset.asset_id+': '+safeError_(err));
    }
  });
  return {checked:assets.length,deleted:deleted,skipped:skipped,failed:failed};
}

function backupSecretaryDatabase() {
  const spreadsheetId=PropertiesService.getScriptProperties().getProperty('DB_SPREADSHEET_ID');
  if(!spreadsheetId)throw new Error('Database belum dibuat.');
  const root=folderByName_('05 - Backup');
  const stamp=Utilities.formatDate(new Date(),APP.timezone,'yyyy-MM-dd_HHmm');
  const daily=root.createFolder('Ruang Sekretaris OSIM - Backup - '+stamp);
  const dbCopy=DriveApp.getFileById(spreadsheetId).makeCopy('Ruang Sekretaris OSIM - Database - '+stamp,daily);
  let contentCopies=0;
  const activeFolder=folderByName_('02 - Dokumen Aktif');
  const files=activeFolder.getFiles();
  while(files.hasNext()){
    const file=files.next();
    if(file.getMimeType()===MimeType.PLAIN_TEXT || /\.json$/i.test(file.getName())){file.makeCopy(file.getName(),daily);contentCopies++;}
  }
  appendObject_('Backup_Log',{backup_id:Utilities.getUuid(),backup_type:'daily_database_and_drafts',drive_file_id:daily.getId(),created_by:'system',created_at:new Date().toISOString(),status:'success',notes:'Database spreadsheet: '+dbCopy.getId()+'; draft JSON files: '+contentCopies});
  // Pertahankan backup harian selama 30 hari; pembersihan hanya menyasar folder backup bertanggal.
  const backupFolders=root.getFolders();
  const cutoff=Date.now()-30*86400000;
  while(backupFolders.hasNext()){
    const folder=backupFolders.next();
    if(folder.getId()===daily.getId())continue;
    if(folder.getName().indexOf('Ruang Sekretaris OSIM - Backup - ')===0 && folder.getDateCreated().getTime()<cutoff)folder.setTrashed(true);
  }
  return {backup_folder_id:daily.getId(),database_copy_id:dbCopy.getId(),draft_files:contentCopies};
}

function saveBranding_(req) {
  const actor=authUser_(req.token);requireSuperAdmin_(actor);const data=req.data||{};
  Object.keys(data).forEach(k=>{if(!/^[a-z0-9_]{2,60}$/.test(k))throw new Error('Kunci pengaturan tampilan tidak valid.');upsertSetting_(k,String(data[k]),'text','Konten tampilan aplikasi.',actor.user_id);});
  audit_(actor,'branding_update','App_Content','branding','Konten tampilan diperbarui.');return getBranding_();
}
function getBranding_(){const out={};readRows_('Settings').forEach(r=>{out[r.setting_key]=r.setting_value;});return out;}
function importTemplate_(req) {
  const actor=authUser_(req.token);requireSuperAdmin_(actor);const t=req.template;
  if(!t||typeof t!=='object'||!t.template_id||!t.name||!['proposal','lpj','document','sheet','slides'].includes(String(t.doc_type||'document')))throw new Error('Paket template tidak memiliki identitas atau jenis dokumen yang valid.');
  const now=new Date().toISOString();const config=JSON.stringify(t);if(config.length>200000)throw new Error('Paket template terlalu besar.');
  const categoryId=String(t.category_id||'activity');
  if(!findById_('Categories','category_id',categoryId))upsertByKey_('Categories','category_id',{category_id:categoryId,name:String(t.category_name||'Dokumen Lainnya'),sort_order:readRows_('Categories').length+1,status:'active',created_at:now,updated_at:now});
  const existing=findById_('Templates','template_id',String(t.template_id));
  const row={template_id:String(t.template_id),name:String(t.name),doc_type:String(t.doc_type),category_id:categoryId,description:String(t.description||''),version:String(t.version||'1.0'),status:'active',config_json:config,created_at:existing?existing.created_at:now,updated_at:now,updated_by:actor.user_id};
  const schema=saveTemplateStructure_(t,row,actor,now,!!existing&&existing.config_json!==config);
  upsertTemplate_(row);
  audit_(actor,'template_import','Templates',row.template_id,existing?'Struktur template diperbarui tanpa menggandakan baris.':'Template baru diimpor.');return {template_id:row.template_id,name:row.name,sections:schema.sections,fields:schema.fields};
}
function updateTemplate_(req){const actor=authUser_(req.token);requireSuperAdmin_(actor);const t=req.template;if(!t||!t.template_id)throw new Error('Template tidak valid.');const old=findById_('Templates','template_id',String(t.template_id));if(!old)throw new Error('Template tidak ditemukan.');Object.keys(t).forEach(k=>{if(Object.prototype.hasOwnProperty.call(old,k)&&!['template_id','created_at','config_json'].includes(k))old[k]=t[k];});const now=new Date().toISOString();if(Array.isArray(t.sections)||Array.isArray(t.fields)){saveTemplateStructure_(t,old,actor,now,true);if(t.config)old.config_json=JSON.stringify(t.config);}old.updated_at=now;old.updated_by=actor.user_id;upsertTemplate_(old);audit_(actor,'template_update','Templates',old.template_id,'Template dan/atau struktur diperbarui.');return templateForClient_(old);}
function saveTemplateSchema_(req){const actor=authUser_(req.token);requireSuperAdmin_(actor);const t=req.template;if(!t||!t.template_id)throw new Error('Schema template tidak valid.');const old=findById_('Templates','template_id',String(t.template_id));if(!old)throw new Error('Template tidak ditemukan.');if(!Array.isArray(t.sections))throw new Error('Schema harus berisi sections.');const now=new Date().toISOString();saveTemplateStructure_(t,old,actor,now,true);old.version=String(t.version||Number(old.version||0)+1);old.config_json=JSON.stringify(Object.assign({},JSON.parse(old.config_json||'{}'),{schema_version:Number(t.schema_version||2)}));old.updated_at=now;old.updated_by=actor.user_id;upsertTemplate_(old);audit_(actor,'template_schema_update','Templates',old.template_id,'Schema template disimpan.');return templateForClient_(old);}
function saveTemplateStructure_(template,row,actor,now,snapshot){
  const sectionDefs=Array.isArray(template.sections)?template.sections:[];
  const externalFields=Array.isArray(template.fields)?template.fields:[];
  if(snapshot&&(sectionDefs.length||externalFields.length)){
    const oldSections=readRows_('Template_Sections').filter(s=>String(s.template_id)===String(row.template_id)&&s.status!=='archived');
    const oldFields=readRows_('Template_Fields').filter(f=>String(f.template_id)===String(row.template_id)&&f.status!=='archived');
    if(oldSections.length||oldFields.length){
      const currentVersion=Number(row.version||0);const nextVersion=Number.isFinite(currentVersion)?String(currentVersion+1):String(row.version||'snapshot')+'-snapshot';
      const previousTemplate=findById_('Templates','template_id',String(row.template_id))||row;
      appendObject_('Template_Versions',{version_id:Utilities.getUuid(),template_id:row.template_id,version:nextVersion,snapshot_json:JSON.stringify({template:previousTemplate,sections:oldSections,fields:oldFields}),created_at:now,created_by:actor.user_id,note:'Snapshot sebelum pembaruan struktur.'});
    }
  }
  readRows_('Template_Sections').filter(s=>String(s.template_id)===String(row.template_id)).forEach(s=>{s.status='archived';upsertByKey_('Template_Sections','section_id',s);});
  readRows_('Template_Fields').filter(f=>String(f.template_id)===String(row.template_id)).forEach(f=>{f.status='archived';upsertByKey_('Template_Fields','field_id',f);});
  const fieldsBySection={};
  externalFields.forEach(f=>{const key=String(f.section_key||'');if(!fieldsBySection[key])fieldsBySection[key]=[];fieldsBySection[key].push(f);});
  sectionDefs.forEach(function(section,i){
    const sectionKey=String(section.key||section.section_key||'section-'+(i+1));
    const fields=(Array.isArray(section.fields)?section.fields:[]).concat(fieldsBySection[sectionKey]||[]);
    const sectionRow={section_id:String(row.template_id)+':'+sectionKey,template_id:String(row.template_id),section_key:sectionKey,title:String(section.title||section.name||'Bagian '+(i+1)),sort_order:Number(section.sort_order||i+1),is_optional:String(!!section.optional),config_json:JSON.stringify(section),status:'active'};
    upsertByKey_('Template_Sections','section_id',sectionRow);
    fields.forEach(function(field,j){
      const fieldKey=String(field.key||field.field_key||'field-'+(j+1));
      const config=Object.assign({},field.config||{});
      ['columns','item_fields','group_label','item_label','amount_label','min_items','max_items'].forEach(k=>{if(Object.prototype.hasOwnProperty.call(field,k))config[k]=field[k];});
      const defaultValue=field.default_value===undefined?'':(typeof field.default_value==='object'?JSON.stringify(field.default_value):String(field.default_value));
      const fieldRow={field_id:String(row.template_id)+':'+sectionKey+':'+fieldKey,template_id:String(row.template_id),section_key:sectionKey,field_key:fieldKey,label:String(field.label||fieldKey),input_type:String(field.input_type||field.type||'text'),default_value:defaultValue,is_editable:field.is_editable===false?'FALSE':'TRUE',is_required:field.is_required===true?'TRUE':'FALSE',sort_order:Number(field.sort_order||j+1),options_json:JSON.stringify(field.options||[]),config_json:JSON.stringify(config),status:'active',created_at:now,updated_at:now,updated_by:actor.user_id};
      upsertByKey_('Template_Fields','field_id',fieldRow);
    });
  });
  return {sections:sectionDefs.length,fields:sectionDefs.reduce((n,s)=>n+(Array.isArray(s.fields)?s.fields.length:0),0)+externalFields.length};
}

function authUser_(token) {
  if(!token)throw new Error('Sesi Ruang OSIM tidak ditemukan. Silakan login kembali.');
  const response=UrlFetchApp.fetch(APP.osimApiUrl,{method:'post',contentType:'text/plain',payload:JSON.stringify({action:'me',token:String(token)}),muteHttpExceptions:true});
  let result;try{result=JSON.parse(response.getContentText());}catch(_){throw new Error('Tidak dapat memvalidasi sesi ke Ruang OSIM.');}
  if(response.getResponseCode()!==200||!result.ok||!result.data||!result.data.user)throw new Error('Sesi Ruang OSIM tidak valid atau telah berakhir.');
  const user=result.data.user;const role=String(user.role_id||'');
  if(!['secretary','super_admin'].includes(role))throw new Error('Akun ini tidak memiliki akses ke Ruang Sekretaris OSIM.');
  if(String(user.status||'active')!=='active')throw new Error('Akun tidak aktif.');
  return user;
}
function requireSuperAdmin_(actor){if(!actor||actor.role_id!=='super_admin')throw new Error('Fitur ini hanya dapat digunakan Super Admin.');}
function withScriptLock_(fn){const lock=LockService.getScriptLock();if(!lock.tryLock(20000))throw new Error('Penyimpanan sedang sibuk. Coba lagi sebentar.');try{return fn();}finally{lock.releaseLock();}}
function getDb_(){const id=PropertiesService.getScriptProperties().getProperty('DB_SPREADSHEET_ID');if(!id)throw new Error('Database belum dibuat. Jalankan setupDatabase() terlebih dahulu.');return SpreadsheetApp.openById(id);}
function ensureFolderTree_(){
  const props=PropertiesService.getScriptProperties();let rootId=props.getProperty('ROOT_FOLDER_ID');let root;
  if(rootId){try{root=DriveApp.getFolderById(rootId);}catch(_){root=null;}}
  if(!root){root=DriveApp.createFolder(APP.appFolderName);props.setProperty('ROOT_FOLDER_ID',root.getId());}
  ['00 - Aset dan Logo','01 - Template','02 - Dokumen Aktif','03 - Arsip Dokumen','04 - Hasil Ekspor','05 - Backup','LPJ - Foto Kegiatan Sementara'].forEach(name=>{let f=root.getFoldersByName(name);if(!f.hasNext())root.createFolder(name);});
  return root;
}
function folderByName_(name){const root=DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('ROOT_FOLDER_ID'));const f=root.getFoldersByName(name);if(!f.hasNext())return root.createFolder(name);return f.next();}
function parseRequest_(e){if(!e||!e.postData||!e.postData.contents)throw new Error('Permintaan kosong.');return JSON.parse(e.postData.contents);}
function json_(obj){return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);}
function safeError_(e){return String(e&&e.message?e.message:e||'Terjadi kesalahan.').slice(0,500);}
function safeFileName_(name){return String(name||'file').replace(/[\\/:*?"<>|\r\n]/g,'_').slice(0,120);}
function readRows_(sheetName){const sh=getDb_().getSheetByName(sheetName);if(!sh||sh.getLastRow()<2)return [];const values=sh.getDataRange().getValues();const headers=values[0].map(String);return values.slice(1).filter(r=>r.some(v=>v!==''&&v!==null)).map(r=>{const o={};headers.forEach((h,i)=>o[h]=r[i] instanceof Date?r[i].toISOString():r[i]);return o;});}
function appendObject_(sheetName,obj){const sh=getDb_().getSheetByName(sheetName);const headers=SCHEMA[sheetName];const row=headers.map(h=>Object.prototype.hasOwnProperty.call(obj,h)?obj[h]:'');sh.appendRow(row);}
function upsertByKey_(sheetName,key,obj){const sh=getDb_().getSheetByName(sheetName);const headers=SCHEMA[sheetName];if(!headers)throw new Error('Tabel tidak dikenal: '+sheetName);const rows=readRows_(sheetName);const idx=rows.findIndex(r=>String(r[key])===String(obj[key]));const values=headers.map(h=>Object.prototype.hasOwnProperty.call(obj,h)?obj[h]:(idx>=0?rows[idx][h]:''));if(idx>=0)sh.getRange(idx+2,1,1,headers.length).setValues([values]);else sh.appendRow(values);}
function findById_(sheetName,key,id){return readRows_(sheetName).find(r=>String(r[key])===String(id))||null;}
function upsertSetting_(key,value,type,description,by){const now=new Date().toISOString();upsertByKey_('Settings','setting_key',{setting_key:key,setting_value:value,value_type:type||'text',description:description||'',updated_at:now,updated_by:by||'system'});}
function upsertTemplate_(row){upsertByKey_('Templates','template_id',row);}
function publicDocument_(r){return {document_id:r.document_id,title:r.title,doc_type:r.doc_type,template_id:r.template_id,category_id:r.category_id,activity_name:r.activity_name,academic_year:r.academic_year,status:r.status,google_doc_id:r.google_doc_id,archive_doc_id:r.archive_doc_id,workspace_file_id:r.workspace_file_id,workspace_file_url:r.workspace_file_url,owner_name:r.owner_name,created_at:r.created_at,updated_at:r.updated_at};}
function readJsonFile_(id){if(!id)throw new Error('Konten dokumen belum tersimpan.');return JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString('UTF-8'));}
function audit_(actor,action,module,id,summary){try{appendObject_('Activity_Log',{log_id:Utilities.getUuid(),actor_user_id:actor.user_id||'system',actor_username:actor.username||'system',action:action,module:module,record_id:id,summary:summary,timestamp:new Date().toISOString()});}catch(err){console.error('Audit log gagal: '+safeError_(err));}}
