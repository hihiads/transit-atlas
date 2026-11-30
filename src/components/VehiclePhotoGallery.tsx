import { t } from '../services/i18n';
import { safeHttpUrl } from '../services/safeUrl';
import { photosForModel } from '../services/vehiclePhotos';

export default function VehiclePhotoGallery({ model }: { model: string }) {
  const photos = photosForModel(model);
  if (!photos.length) {
    return <p className="px-3 pb-2 text-xs text-slate-600">{t("Fotografije ovog modela još nisu dostupne.")}</p>;
  }

  return (
    <div className="grid grid-cols-2 gap-2 px-2 pb-2">
      {photos.map(photo => <figure key={photo.file} className="min-w-0 rounded-lg border border-slate-200">
        <a href={safeHttpUrl(photo.source)} target="_blank" rel="noopener noreferrer">
          <img src={`/vehicle-photos/${photo.file}`} alt={model} loading="lazy" decoding="async"
            className="aspect-[4/3] w-full rounded-t-lg bg-slate-100 object-contain" />
        </a>
        <figcaption className="break-words px-2 py-1.5 text-[11px] leading-snug text-slate-600">
          <a href={safeHttpUrl(photo.source)} target="_blank" rel="noopener noreferrer" className="underline">{photo.author}</a>
          {' · '}
          <a href={safeHttpUrl(photo.licenseUrl)} target="_blank" rel="noopener noreferrer" className="underline">{photo.license}</a>
          <span className="block">{t("Umanjena fotografija")}</span>
        </figcaption>
      </figure>)}
    </div>
  );
}
