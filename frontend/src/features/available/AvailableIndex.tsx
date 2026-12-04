import TableButton from 'components/TableButton';
import { Column } from 'primereact/column';
import { DataTable } from 'primereact/datatable';
import React, { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { formatDate } from 'utils/helpers';
import { RootState } from 'store';
import { Available, fetchAvailable, refreshAvailable } from './availableSlice';
import { createDownload } from 'features/downloads/downloadSlice';
import { Button } from 'primereact/button';

const AvailableIndex: React.FC = () => {
  const { available, lastBatchAdded } = useSelector((state: RootState) => state.available);
  const dispatch = useDispatch();
  const [refreshing, setRefreshing] = React.useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    await dispatch(refreshAvailable());
    setRefreshing(false);
  };

  useEffect(() => {
    dispatch(fetchAvailable());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addedOnBody = (available: Available) => formatDate(new Date(available.addedOn), 'day');

  const actionBody = (available: Available) => {
    return (
      <>
        <TableButton icon="eye" tooltip="Auf iPlayer ansehen" url={`https://www.bbc.co.uk/iplayer/episodes/${available.id}`} />
        <TableButton
          icon="download"
          tooltip="Alle Folgen herunterladen"
          handleClick={() => dispatch(createDownload(`https://www.bbc.co.uk/iplayer/episodes/${available.id}`))}
        />
      </>
    );
  };

  const genreBody = (available: Available) => {
    return available.categories.join(', ');
  };

  const rowClassName = (available: Available) => {
    if (available.downloaded || available.inPlex) {
      return { 'p-highlight2': true };
    } else if (available.addedOn === lastBatchAdded) {
      return { 'p-highlight': true };
    } else {
      return {};
    }
  };

  return (
    <div>
      <h1>Available Programmes</h1>
      <p>
        <Button
          label={refreshing ? 'Lade von der BBC…' : 'Jetzt aktualisieren'}
          icon="mdi mdi-refresh"
          onClick={handleRefresh}
          disabled={refreshing}
        />
      </p>
      {available.length === 0 && !refreshing && (
        <p>Noch keine Sendungen geladen. Die Liste wird einmal täglich von der BBC geholt.</p>
      )}
      <DataTable value={available} autoLayout={true} paginator={true} rows={20} rowClassName={rowClassName}>
        <Column header="Programme" field="title" sortable={true} filter={true} filterMatchMode="contains" />
        <Column header="Synopsis" field="synopsis" />
        <Column
          header="Genres"
          field="categories"
          body={genreBody}
          filter={true}
          // filterField="genres"
          filterMatchMode="contains"
          // filterFunction={genreFilter}
        />
        {/* <Column header="ID" field="id" /> */}
        <Column header="Added On" body={addedOnBody} sortable={true} />
        <Column header="In Plex" body={(a: Available) => (a.inPlex ? '✔' : '')} />
        <Column header="Actions" body={actionBody} />
      </DataTable>
    </div>
  );
};

export default AvailableIndex;
