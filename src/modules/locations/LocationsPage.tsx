import { useState } from 'react';
import { Building2, MapPin, Plus, Shield, Trash2 } from 'lucide-react';
import { useAppStore } from '../../core/state/useAppStore';
import { usePermissions } from '../../shared/hooks/usePermissions';
import {
  Button,
  Card,
  Modal,
  PageHeader,
  Select,
  StatusLabel,
  inputClassName,
  labelClassName,
} from '../../shared/components/UI';

export function LocationsPage({
  view = 'sites',
}: {
  view?: 'sites' | 'buildings' | 'floors' | 'zones' | 'desks';
}) {
  const { can } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const createSite = useAppStore((s) => s.createSite);
  const deleteSite = useAppStore((s) => s.deleteSite);
  const createBuilding = useAppStore((s) => s.createBuilding);
  const deleteBuilding = useAppStore((s) => s.deleteBuilding);
  const createFloor = useAppStore((s) => s.createFloor);
  const createZone = useAppStore((s) => s.createZone);
  const pushToast = useAppStore((s) => s.pushToast);

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [city, setCity] = useState('');
  const [parentId, setParentId] = useState('');
  const [accessLevel, setAccessLevel] = useState<'Public' | 'Standard' | 'Restricted' | 'High Security'>('Standard');

  const handleOpenCreate = () => {
    setName('');
    setCode('');
    setCity('');
    if (view === 'buildings') setParentId(domain.sites[0]?.id || '');
    if (view === 'floors') setParentId(domain.buildings[0]?.id || '');
    if (view === 'zones') setParentId(domain.floors[0]?.id || '');
    setModalOpen(true);
  };

  const handleCreate = () => {
    if (!name.trim() || !code.trim()) {
      pushToast({ type: 'warning', title: 'Nom et code requis' });
      return;
    }
    if (view === 'sites') {
      createSite({
        name: name.trim(),
        code: code.trim().toUpperCase(),
        address: 'Adresse de démonstration',
        city: city.trim() || 'Paris',
        country: 'France',
        timezone: 'Europe/Paris',
        defaultLanguage: 'fr',
        currency: 'EUR',
        openingHours: '08:00 - 19:00',
        mainReceptionName: 'Accueil Principal',
        status: 'Active',
      });
    } else if (view === 'buildings') {
      const res = createBuilding({
        siteId: parentId,
        name: name.trim(),
        code: code.trim().toUpperCase(),
        internalAddress: 'Secteur A',
      });
      if (!res.ok) {
        pushToast({ type: 'error', title: res.error || 'Erreur' });
        return;
      }
    } else if (view === 'floors') {
      const res = createFloor({
        buildingId: parentId,
        name: name.trim(),
        code: code.trim().toUpperCase(),
        levelNumber: 1,
      });
      if (!res.ok) {
        pushToast({ type: 'error', title: res.error || 'Erreur' });
        return;
      }
    } else if (view === 'zones') {
      const res = createZone({
        floorId: parentId,
        name: name.trim(),
        code: code.trim().toUpperCase(),
        accessLevel,
        allowedVisitorTypeIds: ['vt-client', 'vt-partner'],
        capacity: 40,
        rulesSummary: 'Badge visiteur requis.',
      });
      if (!res.ok) {
        pushToast({ type: 'error', title: res.error || 'Erreur' });
        return;
      }
    }
    pushToast({ type: 'success', title: 'Élément créé' });
    setModalOpen(false);
  };

  const titles = {
    sites: 'Gestion des Sites',
    buildings: 'Bâtiments',
    floors: 'Étages',
    zones: 'Zones d’accès',
    desks: 'Postes d’accueil',
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={titles[view]}
        subtitle="Hiérarchie Sites → Bâtiments → Étages → Zones avec intégrité référentielle garantie."
        actions={
          can('sites.manage') &&
          view !== 'desks' && (
            <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={handleOpenCreate}>
              Ajouter
            </Button>
          )
        }
      />

      {view === 'sites' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {domain.sites.map((s) => {
            const bCount = domain.buildings.filter((b) => b.siteId === s.id).length;
            const vCount = domain.visits.filter((v) => v.siteId === s.id).length;
            return (
              <Card key={s.id} className="space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-xs font-mono font-bold text-indigo-600">{s.code}</span>
                    <h3 className="text-base font-bold">{s.name}</h3>
                    <p className="text-xs text-slate-500">
                      {s.address}, {s.city} ({s.country})
                    </p>
                  </div>
                  <StatusLabel label={s.status} tone="success" />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span>
                    Fuseau : <strong className="font-mono">{s.timezone}</strong>
                  </span>
                  <span>
                    Horaires : <strong className="font-mono">{s.openingHours}</strong>
                  </span>
                  <span>
                    Bâtiments : <strong className="font-mono">{bCount}</strong>
                  </span>
                  <span>
                    Visites : <strong className="font-mono">{vCount}</strong>
                  </span>
                </div>
                {can('sites.manage') && (
                  <div className="flex justify-end pt-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Trash2 className="w-3.5 h-3.5 text-red-500" />}
                      onClick={() => {
                        const res = deleteSite(s.id);
                        pushToast({
                          type: res.ok ? 'info' : 'error',
                          title: res.ok ? 'Site supprimé' : 'Suppression bloquée',
                          description: res.error,
                        });
                      }}
                    >
                      Supprimer
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {view === 'buildings' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {domain.buildings.map((b) => {
            const site = domain.sites.find((s) => s.id === b.siteId);
            const flrCount = domain.floors.filter((f) => f.buildingId === b.id).length;
            return (
              <Card key={b.id} className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-indigo-600 font-bold">{b.code}</span>
                  <Building2 className="w-4 h-4 text-slate-400" />
                </div>
                <div>
                  <h3 className="font-bold">{b.name}</h3>
                  <p className="text-xs text-slate-500">
                    {site?.name} · {b.internalAddress}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <span className="font-mono">{flrCount} étage(s)</span>
                  {can('sites.manage') && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const res = deleteBuilding(b.id);
                        pushToast({
                          type: res.ok ? 'info' : 'error',
                          title: res.ok ? 'Bâtiment supprimé' : 'Suppression bloquée',
                          description: res.error,
                        });
                      }}
                    >
                      Supprimer
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {view === 'floors' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {domain.floors.map((f) => {
            const bld = domain.buildings.find((b) => b.id === f.buildingId);
            const zCount = domain.zones.filter((z) => z.floorId === f.id).length;
            return (
              <Card key={f.id} className="space-y-2">
                <span className="font-mono text-xs text-indigo-600 font-bold">{f.code}</span>
                <h3 className="font-bold">{f.name}</h3>
                <p className="text-xs text-slate-500">
                  Bâtiment : {bld?.name} · Niveau {f.levelNumber}
                </p>
                <p className="text-xs font-mono pt-2 border-t border-slate-100 dark:border-slate-800">
                  {zCount} zone(s) configurée(s)
                </p>
              </Card>
            );
          })}
        </div>
      )}

      {view === 'zones' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {domain.zones.map((z) => {
            const flr = domain.floors.find((f) => f.id === z.floorId);
            const bld = domain.buildings.find((b) => b.id === flr?.buildingId);
            return (
              <Card key={z.id} className="space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="font-mono text-xs text-indigo-600 font-bold">{z.code}</span>
                    <h3 className="font-bold">{z.name}</h3>
                    <p className="text-xs text-slate-500">
                      {bld?.name} · {flr?.name}
                    </p>
                  </div>
                  <StatusLabel
                    label={z.accessLevel}
                    tone={
                      z.accessLevel === 'High Security'
                        ? 'danger'
                        : z.accessLevel === 'Restricted'
                        ? 'warning'
                        : 'info'
                    }
                  />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{z.rulesSummary}</p>
                <p className="text-xs font-mono text-slate-400">Capacité : {z.capacity} pers.</p>
              </Card>
            );
          })}
        </div>
      )}

      {view === 'desks' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {domain.receptionDesks.map((d) => {
            const site = domain.sites.find((s) => s.id === d.siteId);
            return (
              <Card key={d.id} className="flex items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <MapPin className="w-5 h-5 text-indigo-600 mt-0.5" />
                  <div>
                    <p className="font-mono text-xs text-slate-400">{d.code}</p>
                    <h3 className="font-bold">{d.name}</h3>
                    <p className="text-xs text-slate-500">
                      {site?.name} · Agent : {d.activeReceptionistName}
                    </p>
                  </div>
                </div>
                <StatusLabel label={d.status} tone={d.status === 'Open' ? 'success' : 'neutral'} />
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`Ajouter — ${titles[view]}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Annuler
            </Button>
            <Button variant="primary" onClick={handleCreate}>
              Enregistrer
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className={labelClassName}>Nom *</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputClassName} />
          </div>
          <div>
            <label className={labelClassName}>Code *</label>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className={`${inputClassName} font-mono`}
            />
          </div>
          {view === 'sites' && (
            <div>
              <label className={labelClassName}>Ville</label>
              <input value={city} onChange={(e) => setCity(e.target.value)} className={inputClassName} />
            </div>
          )}
          {view === 'buildings' && (
            <div>
              <label className={labelClassName}>Site parent</label>
              <Select
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className={inputClassName}
              >
                {domain.sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {view === 'floors' && (
            <div>
              <label className={labelClassName}>Bâtiment parent</label>
              <Select
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className={inputClassName}
              >
                {domain.buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {view === 'zones' && (
            <>
              <div>
                <label className={labelClassName}>Étage parent</label>
                <Select
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value)}
                  className={inputClassName}
                >
                  {domain.floors.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className={labelClassName}>Niveau d’accès</label>
                <Select
                  value={accessLevel}
                  onChange={(e) =>
                    setAccessLevel(e.target.value as typeof accessLevel)
                  }
                  className={inputClassName}
                >
                  <option value="Public">Public</option>
                  <option value="Standard">Standard</option>
                  <option value="Restricted">Restricted</option>
                  <option value="High Security">High Security</option>
                </Select>
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
