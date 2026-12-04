import { useMemo, useState } from 'react';
import { Building2, Plus, UserCheck } from 'lucide-react';
import { Employee } from '../../core/domain/types';
import { useAppStore } from '../../core/state/useAppStore';
import { usePermissions } from '../../shared/hooks/usePermissions';
import { ColumnDef, DataTable } from '../../shared/components/DataTable';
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

export function PeoplePages({
  view = 'employees',
}: {
  view?: 'employees' | 'hosts' | 'departments' | 'contractors';
}) {
  const { can, accessibleSites } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const createEmployee = useAppStore((s) => s.createEmployee);
  const updateEmployee = useAppStore((s) => s.updateEmployee);
  const pushToast = useAppStore((s) => s.pushToast);

  const [addOpen, setAddOpen] = useState(false);
  const [editEmp, setEditEmp] = useState<Employee | null>(null);
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    departmentId: domain.departments[0]?.id || '',
    roleTitle: '',
    siteId: accessibleSites[0]?.id || domain.sites[0]?.id || '',
    isHost: true,
  });

  const employees = useMemo(() => {
    return domain.employees.filter((e) => {
      if (activeSiteId !== 'all' && e.siteId !== activeSiteId) return false;
      if (view === 'hosts') return e.isHost;
      return true;
    });
  }, [domain.employees, activeSiteId, view]);

  const contractors = useMemo(
    () => domain.visitors.filter((v) => v.visitorTypeId === 'vt-contractor'),
    [domain.visitors]
  );

  const getDept = (id: string) => domain.departments.find((d) => d.id === id);
  const getSite = (id: string) => domain.sites.find((s) => s.id === id);

  if (view === 'departments') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Départements"
          subtitle="Structure organisationnelle et rattachement des collaborateurs par site."
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {domain.departments.map((dept) => {
            const count = domain.employees.filter((e) => e.departmentId === dept.id).length;
            const site = getSite(dept.siteId);
            return (
              <Card key={dept.id} className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-indigo-600 font-semibold">
                    {dept.code}
                  </span>
                  <Building2 className="w-4 h-4 text-slate-400" />
                </div>
                <div>
                  <h3 className="text-base font-bold">{dept.name}</h3>
                  <p className="text-xs text-slate-500">{site?.name}</p>
                </div>
                <p className="text-xs font-mono text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {count} collaborateur(s)
                </p>
              </Card>
            );
          })}
        </div>
      </div>
    );
  }

  if (view === 'contractors') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Prestataires externes"
          subtitle="Intervenants techniques et sous-traitants suivis sur les sites."
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {contractors.map((c) => (
            <Card key={c.id} className="flex items-center justify-between gap-4">
              <div>
                <h3 className="font-bold">
                  {c.firstName} {c.lastName}
                </h3>
                <p className="text-xs text-slate-500">
                  {c.organization} · {c.jobTitle}
                </p>
                <p className="text-xs font-mono text-slate-400 mt-1">{c.email}</p>
              </div>
              <StatusLabel
                label={c.status}
                tone={c.status === 'Active' ? 'success' : 'danger'}
              />
            </Card>
          ))}
        </div>
      </div>
    );
  }

  const columns: ColumnDef<Employee>[] = [
    {
      key: 'name',
      header: 'Collaborateur',
      sortable: true,
      sortValue: (r) => `${r.lastName} ${r.firstName}`,
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">
            {r.firstName} {r.lastName}
          </p>
          <p className="text-xs text-slate-500">{r.roleTitle}</p>
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Contact',
      render: (r) => (
        <div className="text-xs">
          <p>{r.email}</p>
          <p className="text-slate-400 font-mono">{r.phone}</p>
        </div>
      ),
    },
    {
      key: 'dept',
      header: 'Département & Site',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{getDept(r.departmentId)?.name}</p>
          <p className="text-slate-500">{getSite(r.siteId)?.code}</p>
        </div>
      ),
    },
    {
      key: 'activity',
      header: 'Visites liées',
      render: (r) => {
        const expected = domain.visits.filter(
          (v) => v.hostEmployeeId === r.id && (v.status === 'Scheduled' || v.status === 'Approved')
        ).length;
        const present = domain.visits.filter(
          (v) => v.hostEmployeeId === r.id && v.status === 'Checked-in'
        ).length;
        return (
          <div className="text-xs font-mono tabular-nums">
            <span>{present} présents</span> · <span className="text-slate-500">{expected} attendus</span>
          </div>
        );
      },
    },
    {
      key: 'availability',
      header: 'Disponibilité',
      render: (r) => (
        <StatusLabel
          label={r.status === 'Inactive' ? 'Désactivé' : r.availability}
          tone={
            r.status === 'Inactive'
              ? 'neutral'
              : r.availability === 'Available'
              ? 'success'
              : 'warning'
          }
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) =>
        can('users.manage') ? (
          <div className="flex justify-end gap-1.5">
            <Button variant="ghost" size="sm" onClick={() => setEditEmp(r)}>
              Modifier
            </Button>
          </div>
        ) : null,
    },
  ];

  const handleCreate = () => {
    if (!form.firstName.trim() || !form.lastName.trim() || !form.email.trim()) {
      pushToast({ type: 'warning', title: 'Champs obligatoires manquants' });
      return;
    }
    createEmployee({
      ...form,
      status: 'Active',
      availability: 'Available',
      notifyByEmailSim: true,
      notifyInApp: true,
    });
    pushToast({ type: 'success', title: 'Collaborateur ajouté' });
    setAddOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={view === 'hosts' ? 'Annuaire des Hôtes' : 'Employés & Collaborateurs'}
        subtitle="Consultez la disponibilité des hôtes, leurs visites attendues et préférences de notification."
        actions={
          can('users.manage') && (
            <Button
              variant="primary"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => setAddOpen(true)}
            >
              Ajouter un employé
            </Button>
          )
        }
      />

      <DataTable
        data={employees}
        columns={columns}
        searchPlaceholder="Rechercher nom, fonction, département..."
        searchFilter={(r, q) =>
          `${r.firstName} ${r.lastName} ${r.email} ${r.roleTitle}`.toLowerCase().includes(q)
        }
      />

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Ajouter un collaborateur"
        footer={
          <>
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              Annuler
            </Button>
            <Button variant="primary" onClick={handleCreate}>
              Créer
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelClassName}>Prénom *</label>
            <input
              value={form.firstName}
              onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Nom *</label>
            <input
              value={form.lastName}
              onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>E-mail *</label>
            <input
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Téléphone</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Département</label>
            <Select
              value={form.departmentId}
              onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
              className={inputClassName}
            >
              {domain.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className={labelClassName}>Site</label>
            <Select
              value={form.siteId}
              onChange={(e) => setForm({ ...form, siteId: e.target.value })}
              className={inputClassName}
            >
              {domain.sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="sm:col-span-2">
            <label className={labelClassName}>Fonction</label>
            <input
              value={form.roleTitle}
              onChange={(e) => setForm({ ...form, roleTitle: e.target.value })}
              className={inputClassName}
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(editEmp)}
        onClose={() => setEditEmp(null)}
        title={`Gérer ${editEmp?.firstName} ${editEmp?.lastName}`}
        footer={
          <Button variant="primary" onClick={() => setEditEmp(null)}>
            Fermer
          </Button>
        }
      >
        {editEmp && (
          <div className="space-y-4">
            <div>
              <label className={labelClassName}>Site d’affectation</label>
              <Select
                value={editEmp.siteId}
                onChange={(e) => {
                  updateEmployee(editEmp.id, { siteId: e.target.value });
                  setEditEmp({ ...editEmp, siteId: e.target.value });
                }}
                className={inputClassName}
              >
                {domain.sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className={labelClassName}>Disponibilité déclarée</label>
              <Select
                value={editEmp.availability}
                onChange={(e) => {
                  const val = e.target.value as Employee['availability'];
                  updateEmployee(editEmp.id, { availability: val });
                  setEditEmp({ ...editEmp, availability: val });
                }}
                className={inputClassName}
              >
                <option value="Available">Available</option>
                <option value="In Meeting">In Meeting</option>
                <option value="Out of Office">Out of Office</option>
                <option value="Remote">Remote</option>
              </Select>
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={editEmp.status === 'Active'}
                onChange={(e) => {
                  const st = e.target.checked ? 'Active' : 'Inactive';
                  updateEmployee(editEmp.id, { status: st });
                  setEditEmp({ ...editEmp, status: st });
                }}
              />
              <span>Collaborateur actif</span>
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <UserCheck className="w-4 h-4 text-indigo-600" />
              <input
                type="checkbox"
                checked={editEmp.isHost}
                onChange={(e) => {
                  updateEmployee(editEmp.id, { isHost: e.target.checked });
                  setEditEmp({ ...editEmp, isHost: e.target.checked });
                }}
              />
              <span>Autorisé à recevoir des visiteurs (Hôte)</span>
            </label>
          </div>
        )}
      </Modal>
    </div>
  );
}
